'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createWorld,makeSet} = require('../local-randomizer.cjs');
const {experience} = require('../local-growth.cjs');
const {createServer} = require('../local-battle.cjs');
const {store} = require('../local-save.cjs');
const progression = require('../local-progression.cjs');

test('Forest return to Route 2 respects manual trainer and portal blockers', () => {
 const trainer = progression.trainers.find(t=>t.zone==='forest');
 const old = structuredClone(trainer.policy);
 try {
  trainer.policy.mandatory = true;
  trainer.policy.blockedConnections = ['Viridian Forest:0:b'];
  const run = {selected:0,bag:{},starters:[{item:''}],progress:{...progression.state({}),zone:'forest',rivalWon:true}};
  assert.ok(progression.view(run).progress.links.find(l=>l.id==='Viridian Forest:0:b').blockers.includes(trainer.id));
  assert.throws(()=>progression.travel(run,'Viridian Forest:0:b'),/blocking/);
  run.progress.won=progression.trainers.map(t=>t.id);
  progression.travel(run,'Viridian Forest:0:b');
  assert.equal(run.progress.zone,'south');
 } finally {Object.assign(trainer.policy,old);}
});

for (const level of [14,15]) test(`FireRed Bulbasaur level ${level+1}: ${level===14?'two move choices, skip/replace and reload':'randomized evolution and persistent attributes'}`, async () => {
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'kaizo-learning-')), file=path.join(directory,'save.json');
 const world=createWorld(9);
 const mon={...makeSet(world,'Bulbasaur',level),moves:['dragonrage','splash','swift','growl'],ability:'Shell Armor'};
 const foe={...makeSet(world,'Caterpie',1),moves:['splash'],ability:'Run Away'};
 const run={id:'learning',world,starters:[mon],rivals:[foe,foe,foe],selected:0,bag:{},knowledge:{},
  playerState:{hp:9999,status:'',statusState:{},experience:experience('FLUCTUATING',level+1)-1,pp:{}},progress:progression.state({})};
 if (level===14) Object.assign(run.progress,{zone:'forest',rivalWon:true,parties:{T1:[foe,foe]}});
 store(file).write(run,null);
 let server,origin;
 async function start() {server=createServer({saveFile:file});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;}
 async function close() {server.closeAllConnections();await new Promise(r=>server.close(r));}
 async function post(route,body) {const response=await fetch(`${origin}/api/${route}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await response.json();assert.equal(response.status,200,JSON.stringify(result));return result;}
 try {
  await start();await fetch(`${origin}/api/resume`);
  let battle=level===14 ? await post('progression',{id:run.id,action:'battle',target:'T1'}) : await post('encounter',{id:run.id});
  battle=await post('choice',{id:battle.id,choice:'move 1'});
  assert.equal(battle.ended,level!==14);assert.equal(battle.player[0].level,level+1);
  if(level===14) {
   assert.equal(battle.pendingLearning.length,2);
   const learned=battle.pendingLearning[0].move;
   battle=await post('choice',{id:battle.id,choice:'learn 1'});
   assert.equal(battle.team[0].moves[0].id,learned);
   assert.equal(battle.team[0].moves[0].pp,battle.team[0].moves[0].maxpp);
   await close();await start();
   const resumed=await (await fetch(`${origin}/api/resume`)).json();
   assert.deepEqual(resumed.battle.pendingLearning,battle.pendingLearning);
   battle=await post('choice',{id:battle.id,choice:'learn 0'});
   assert.equal(battle.turn,2); // Learning and skipping do not spend a turn.
   battle=await post('choice',{id:battle.id,choice:'move 3'});
   assert.equal(battle.ended,true);
   const view=await post('progression',{id:run.id,action:'view'});
   assert.equal(view.starters[0].moves[0].replace(/[^a-z0-9]/gi,'').toLowerCase(),learned);
   assert.equal(view.progress.rivalWon,true);
  } else {
   const view=await post('progression',{id:run.id,action:'view'});
   const target=world.species[world.species.bulbasaur.evolutions[0].target];
   assert.equal(view.starters[0].species,target.name);
   assert.equal(view.starters[0].level,16);
   assert.ok(target.abilities.includes(view.starters[0].ability));
   assert.notDeepEqual(view.starters[0].ivs,mon.ivs);
   assert.deepEqual(view.starters[0].moves,target.learnset.filter(m=>m.level<=16).slice(-4).map(m=>require('../dist/sim').Dex.moves.get(m.move).name));
   assert.ok(view.evolutionNotice.includes(target.name));
   assert.equal(store(file).read().run.playerState.experience,battle.player[0].experience);
  }
 } finally {if(server?.listening)await close();fs.rmSync(directory,{recursive:true,force:true});}
});
