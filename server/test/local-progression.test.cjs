'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const progression = require('../local-progression.cjs');
const { createWorld, makeSet } = require('../local-randomizer.cjs');
const { store } = require('../local-save.cjs');
const { createServer, createKaizoBattle } = require('../local-battle.cjs');
const { moveRestriction } = require('../local-kaizo-rules.cjs');
const { equip, allowedHeldItem } = require('../local-run.cjs');
function fixture() {
 const world = createWorld(9), starters = world.starters.map(s => makeSet(world,s.species,100));
 starters[0] = { ...makeSet(world,'Mew',100), moves: ['psychic','icebeam','flamethrower','thunderbolt'], ability: 'Shell Armor' };
 return { id: 'progression-test', world, starters, rivals: world.starters.map(s => makeSet(world,s.species,8)), selected: 0, bag: {}, knowledge: {},
  progress: { ...progression.state({}), zone: 'forest', rivalWon: true } };
}
test('City and Forest healing restore HP/status/PP without changing XP', () => {
 const run = fixture();
 run.playerState = { hp: 1, status: 'psn', statusState: {}, experience: 1234567, pp: { psychic: 0 } };
 progression.heal(run);
 for (const zone of ['forest','viridian','pewter','route3','pallet','cerulean','vermilion','lavender','celadon','fuchsia','cinnabar','saffron']) {
  run.progress.zone = zone;
  progression.heal(run);
  const battle = createKaizoBattle(run, {team:[run.rivals[0]],wild:true});
  const mon = battle.p1.pokemon[0];
  assert.equal(mon.hp, mon.maxhp);
  assert.equal(mon.status, '');
  assert.ok(mon.baseMoveSlots.every(m => m.pp === m.maxpp));
  assert.equal(mon.experience, 1234567);
  battle.destroy();
 }
 run.progress.zone = 'route1';
 assert.throws(() => progression.heal(run), /unavailable/);
});

test('Route 1 reaches Viridian City with every atlas city item and reusable rest-stop healing', () => {
 const run=fixture(); run.progress.zone=progression.state({}).zone;
 assert.equal(run.progress.zone,'route1');
 assert.equal(progression.view(run).progress.zoneInfo.name,'Route 1');
 assert.notDeepEqual(progression.zones.route1.rect,progression.zones.south.rect);
 progression.travel(run,'route1-viridian');
 const city=progression.view(run).progress;
 assert.equal(city.zoneInfo.name,'Viridian City');
 assert.deepEqual(city.items.map(i=>i.id),['I7','I8','I9']);
 const [x,y,w,h]=city.zoneInfo.rect;
 for (const i of city.items) {
  assert.ok(i.x>=x && i.x<x+w && i.y>=y && i.y<y+h);
  // Respect manually assigned item locks while testing city placement/collection.
  run.progress.won.push(...i.blockers.filter(id=>!run.progress.won.includes(id)));
  progression.collect(run,i.id);
 }
 assert.equal(run.progress.collected.length,3);
 progression.heal(run); progression.heal(run);
 progression.travel(run,'viridian-route2');
 progression.travel(run,'Viridian Forest:0:a');
 assert.equal(run.progress.zone,'forest');
 progression.travel(run,'Viridian Forest:0:b');
 progression.travel(run,'route2-viridian');
 progression.heal(run);
 progression.travel(run,'viridian-route1');
 assert.equal(run.progress.zone,'route1');
});

test('27 atlas trainers join to game IDs and already boosted parties; all original early portal pairs retained', () => {
 const early=progression.trainers.filter(t=>t.verification==='verified-source-join');
 assert.equal(early.length,27);
 assert.equal(new Set(early.map(t => t.trainerId)).size,27);
 for (const t of early) { assert.equal(t.verification,'verified-source-join'); assert.deepEqual(t.effectiveLevels,t.pokemonLevels); assert.equal(t.numPokemon,t.effectiveLevels.length); }
 assert.ok(progression.links.filter(l => l.source === 'atlas portal').length>24);
 assert.deepEqual(progression.links.find(l => l.id === 'Mt. Moon:2:a').point,{x:2907,y:512});
 const run = fixture(), t = progression.trainers[0];
 const first = progression.encounter(run,t.id), second = progression.encounter(run,t.id);
 assert.deepEqual(first.team.map(p => p.level),[9,9]); assert.deepEqual(first,second);
 assert.ok(first.team.every(p => p.nature && p.gender && Object.values(p.ivs).some(v => v !== 0)));
});
test('optional routes remain open, gym requires actual wins, dungeon entry is not floor entry', () => {
 const run = fixture();
 run.progress.won.push(...progression.view(run).progress.links.find(l => l.id === 'Viridian Forest:1:a').blockers);
 progression.travel(run,'Viridian Forest:1:a');
 assert.throws(() => progression.travel(run,'pewter-route3'),/blocking/);
 run.progress.won.push(...progression.view(run).progress.links.find(l => l.id === 'Pewter Gym:0:a').blockers);
 progression.travel(run,'Pewter Gym:0:a');
 assert.throws(() => progression.travel(run,'Pewter Gym:0:b'),/blocking/);
 run.progress.won.push('T293');
 assert.throws(() => progression.travel(run,'Pewter Gym:0:b'),/blocking/); // Brock's game auto-flags do not count as Liam wins.
 run.progress.won.push('T292','T6'); progression.travel(run,'Pewter Gym:0:b');
 run.progress.won.push(...progression.view(run).progress.links.find(l => l.id === 'pewter-route3').blockers);
 progression.travel(run,'pewter-route3');
 // Respect the editable Route 3 trainer requirements before entering Mt. Moon.
 run.progress.won.push(...progression.view(run).progress.links.find(l => l.id === 'Mt. Moon:0:a').blockers);
 progression.travel(run,'Mt. Moon:0:a');
 progression.travel(run,'Mt. Moon:1:a'); progression.travel(run,'Mt. Moon:2:a');
 assert.equal(run.progress.zone,'moonB2a');
 progression.travel(run,'Mt. Moon:2:b'); progression.travel(run,'Mt. Moon:1:b');
 assert.deepEqual(run.progress.visitedDungeons,['moon']);
 run.progress.won.push(...progression.view(run).progress.links.find(l => l.id === 'Mt. Moon:0:b').blockers);
 progression.travel(run,'Mt. Moon:0:b'); progression.travel(run,'Mt. Moon:0:a'); assert.equal(run.progress.zone,'moon1');
});
test('manual item/trainer/portal locks apply directly and can be removed; collection cannot duplicate', () => {
 const run = fixture(), trainer = progression.trainers[0], item = progression.items.find(i => i.zone === 'forest');
 const original = structuredClone(trainer.policy);
 try {
  Object.assign(trainer.policy,{ mandatory: false, blockedItems: [item.id], blockedConnections: ['Viridian Forest:1:a'] });
  assert.throws(() => progression.travel(run,'Viridian Forest:1:a'),/blocking/);
  trainer.policy.blockedConnections=[];
  trainer.policy.blockedItems=[];
  assert.equal(progression.view(run).progress.items.find(i => i.id===item.id).blockers.length,0);
  Object.assign(trainer.policy,{mandatory:true,blockedItems:[item.id]});
  assert.throws(() => progression.collect(run,item.id),/blocking/);
  assert.throws(() => progression.travel(run,'Viridian Forest:1:a'),/blocking/);
  run.progress.won.push(trainer.id);
  const result = progression.collect(run,item.id); assert.ok(result.collectedItem);
  assert.throws(() => progression.collect(run,item.id),/unavailable/);
  assert.throws(() => progression.encounter(run,trainer.id),/Rematches/);
 } finally { Object.assign(trainer.policy,original); }
});
test('held-item and direct move restrictions cover lab/wild battles and preserve opponent and Mimic exceptions', () => {
 const run = fixture(); run.bag.leftovers=1;
 assert.throws(()=>equip(run,'leftovers'),/Only consumable/);
 assert.equal(allowedHeldItem('Oran Berry'),true); assert.equal(allowedHeldItem('Smoke Ball'),true);
 run.starters[0].item='Leftovers'; progression.encounter(run,'T1'); assert.equal(run.starters[0].item,'');
 equip(run,'');
 const battle=createKaizoBattle(run,{trainerId:'T1',team:[makeSet(run.world,'Pidgey',9)]});
 try {
  const p=battle.p1.pokemon[0];
  assert.ok(moveRestriction(battle,p,'recover')); assert.ok(moveRestriction(battle,p,'surf'));
  assert.equal(moveRestriction(battle,battle.p2.pokemon[0],'recover'),'');
  battle.mapTrainerId=null; assert.ok(moveRestriction(battle,p,'recover')); battle.mapTrainerId='trainer';
  p.baseMoveSlots=p.baseMoveSlots.map(s=>({...s})); p.moveSlots=p.moveSlots.map(s=>({...s}));
  p.baseMoveSlots[0].id='mimic';p.moveSlots[0].id='recover'; assert.equal(moveRestriction(battle,p,'recover'),'');
  p.ability='hugepower'; assert.ok(moveRestriction(battle,p,'tackle'));
  assert.equal(moveRestriction(battle,p,'psychic'),'');
 } finally { battle.destroy(); }
});
test('local save resumes a live battle deterministically, grants wins only through engine and preserves HP/PP/XP between trainers', async () => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(),'kaizo-progression-')), file = path.join(dir,'save.json');
 const run = fixture();
 // Keep this persistence fixture independent of randomized immunities such as Wonder Guard.
 run.progress.parties.T1 = ['Caterpie','Metapod'].map(s=>({...makeSet(run.world,s,9),ability:'Run Away',moves:['splash']}));
 const probe = createKaizoBattle(run,{trainerId:'probe',team:[run.rivals[0]]});
 run.playerState = { hp: Math.ceil(probe.p1.pokemon[0].maxhp * .8), status: 'brn', statusState: {},
  experience: probe.p1.pokemon[0].experience, pp: {psychic:8,icebeam:8,flamethrower:8,thunderbolt:8} };
 probe.destroy();
 store(file).write(run,null);
 let server, origin;
 async function start() { server=createServer({saveFile:file}); await new Promise(r=>server.listen(0,'127.0.0.1',r)); origin=`http://127.0.0.1:${server.address().port}`; }
 async function close() { server.closeAllConnections(); await new Promise(r=>server.close(r)); }
 async function post(route,body) { const response=await fetch(`${origin}/api/${route}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}); const result=await response.json(); assert.equal(response.status,200,JSON.stringify(result)); return result; }
 try {
  await start(); const resumed=await (await fetch(`${origin}/api/resume`)).json(); assert.equal(resumed.progress.zone,'forest');
  let battle=await post('progression',{id:run.id,action:'battle',target:'T1'});
  const originalId=battle.id;
  battle=await post('choice',{id:battle.id,choice:'move 1'});
  assert.equal(battle.ended,false); // Rick still has a second Pokémon.
  await close(); await start();
  const saved=await (await fetch(`${origin}/api/resume`)).json(); assert.equal(saved.battle.id,originalId);
  assert.deepEqual(saved.battle.player,battle.player); assert.deepEqual(saved.battle.opponent,battle.opponent); assert.equal(saved.battle.turn,battle.turn);
  battle=saved.battle;
  for(let turn=0;turn<200&&!battle.ended;turn++) {
   const moves=battle.request.active[0].moves;
   const index=moves.findIndex(m=>!m.disabled&&(m.pp>0||m.pp===undefined));
   battle=await post('choice',{id:battle.id,choice:`move ${index+1}`});
  }
  assert.equal(battle.winner,'Player');
  const view=await post('progression',{id:run.id,action:'view'}); assert.ok(view.progress.won.includes('T1'));
  const next=await post('progression',{id:run.id,action:'battle',target:'T2'});
  assert.equal(next.player[0].hp,battle.player[0].hp); assert.equal(next.player[0].experience,battle.player[0].experience);
  assert.ok(next.player[0].hp < next.player[0].maxhp); assert.equal(next.player[0].status,'brn');
  assert.ok(next.player[0].moves[0].pp < 8);
  assert.deepEqual(next.player[0].moves.map(m=>m.pp),battle.player[0].moves.map(m=>m.pp));
  assert.equal(next.opponentTeam.length,3); assert.equal(next.opponent[0].level,11);
 } finally { if(server?.listening) await close(); fs.rmSync(dir,{recursive:true,force:true}); }
});

test('complete Kanto preserves every atlas marker, party and directional portal ID', () => {
 const source=require('../../docs/progression/source-inventory.json');
 assert.equal(progression.trainers.length,source.trainers.length+6);
 assert.equal(progression.items.length,source.items.length);
 assert.deepEqual(progression.trainers.find(t=>t.id==='league-indigo').effectiveLevels,[78,77,78,81,77,81]);
 assert.ok(progression.trainers.filter(t=>t.id.startsWith('league-')).every(t=>t.numPokemon===6));
 for(const t of source.trainers) {
  const actual=progression.trainers.find(m=>m.id===t.markerId);
  assert.equal(actual.name,t.raw.name); assert.deepEqual(actual.effectiveLevels,t.raw.pokemonLevels);
  assert.equal(actual.numPokemon,t.raw.numPokemon);
 }
 for(const i of source.items) assert.ok(progression.items.some(m=>m.id===i.markerId&&m.x===i.raw.x&&m.y===i.raw.y));
 assert.equal(new Set(progression.links.map(l=>l.id)).size,progression.links.length);
 for(const l of progression.links.filter(l=>l.source==='atlas portal')) {
  const reverse=progression.links.find(r=>r.id===l.id.slice(0,-1)+(l.id.endsWith('a')?'b':'a'));
  assert.equal(reverse.to,l.from);assert.equal(reverse.from,l.to);assert.deepEqual(reverse.arrival,l.point);
 }
 const reachable=new Set(['route1']);
 for(let n=0;n<Object.keys(progression.zones).length;n++) for(const l of progression.links) if(reachable.has(l.from)) reachable.add(l.to);
 assert.deepEqual(Object.keys(progression.zones).filter(z=>!reachable.has(z)),[]);
});

test('both Fuchsia approaches and both Cinnabar approaches remain independent and reversible', () => {
 for(const path of [
  ['lavender','route12','route13','route14','route15','fuchsia'],
  ['celadon','route16','route17','route18','fuchsia'],
  ['pallet','route21','cinnabar'],
 ]) {
  const run=fixture();run.progress.zone=path[0];run.progress.won=progression.trainers.map(t=>t.id);
  for(let i=1;i<path.length;i++) progression.travel(run,`${path[i-1]}-${path[i]}`);
  for(let i=path.length-1;i>0;i--) progression.travel(run,`${path[i]}-${path[i-1]}`);
  assert.equal(run.progress.zone,path[0]);
 }
 const run=fixture();run.progress.zone='fuchsia';run.progress.won=progression.trainers.map(t=>t.id);
 for(const id of ['fuchsia-route19','route19-route20east','Seafoam Islands:14:a','Seafoam Islands:0:b','route20west-cinnabar']) progression.travel(run,id);
 assert.equal(run.progress.zone,'cinnabar');assert.deepEqual(run.progress.visitedDungeons,['seafoam']);
});

test('trainer locks use only the override policies, including gym exits, Route 5 and League access', () => {
 const run=fixture();
 // Route 5 needs the rival, not Bill's route or bridge trainers.
 run.progress.zone='cerulean';
 assert.throws(()=>progression.travel(run,'cerulean-route5'),/blocking/);
 run.progress.won=['T29'];progression.travel(run,'cerulean-route5');
 run.progress.zone='ceruleanGym';
 assert.throws(()=>progression.travel(run,'Cerulean Gym:0:b'),/blocking/);
 run.progress.won=['T294','T295','T296'];progression.travel(run,'Cerulean Gym:0:b');
 // No implicit badge/rival/League gates: the override file owns requirements.
 assert.ok(progression.links.every(l=>!l.required?.length&&!l.requiredVisits?.length));
 assert.ok(!progression.links.some(l=>l.from==='route23'&&['indigo','leagueApproach'].includes(l.to)));
 run.progress.won=progression.trainers.map(t=>t.id);
 for(const [from,to] of [['indigo','bruno'],['bruno','agatha'],['agatha','lance'],['lance','champion']]) {
  run.progress.zone=from;progression.travel(run,`${from}-${to}`);
 }
 assert.equal(progression.view(run).progress.champion,true);
});

test('Tower permits unlimited revisits; Forest healing remains available after trainer start', () => {
 const run=fixture();progression.heal(run);progression.encounter(run,'T1');
 assert.equal(progression.view(run).progress.healingAvailable,true);
 progression.heal(run);
 run.progress.won.push(...progression.view(run).progress.links.find(l=>l.id==='Viridian Forest:0:b').blockers);
 progression.travel(run,'Viridian Forest:0:b');assert.equal(run.progress.zone,'south');
 run.progress.zone='lavender';progression.travel(run,'Pokemon Tower:0:a');
 run.progress.won.push('T133');progression.travel(run,'Pokemon Tower:0:b');
 progression.travel(run,'Pokemon Tower:0:a');
 progression.travel(run,'tower2-tower3');assert.equal(run.progress.zone,'tower3');
 assert.deepEqual(run.progress.visitedDungeons,['tower']);
 run.progress.zone='lavender';progression.travel(run,'Pokemon Tower:0:a');assert.equal(run.progress.zone,'tower2');
});

test('additive Kanto save migration retains saved randomizer data and evolution graph', () => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kaizo-kanto-migration-')),file=path.join(dir,'save.json');
 try {
  const run=fixture();store(file).write(run,null);
  const data=JSON.parse(fs.readFileSync(file,'utf8'));data.contentHash=progression.legacyHash;fs.writeFileSync(file,JSON.stringify(data));
  const restored=store(file).read().run;
  assert.deepEqual(restored.world.species,data.run.world.species);
  assert.equal(restored.world.rng.state,run.world.rng.state);
  assert.deepEqual(restored.progress,run.progress);
  data.contentHash='older-early-map';fs.writeFileSync(file,JSON.stringify(data));
  assert.deepEqual(store(file).read().run.world.species,data.run.world.species);
  data.run.progress.won.push('T-unknown');fs.writeFileSync(file,JSON.stringify(data));
  assert.throws(()=>store(file).read(),/different progression/);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});


test('story trainer locks are absent and manual trainer policies still control access', () => {
 const run=fixture();
 assert.ok(progression.trainers.every(t=>!t.storyRequired && !t.required?.length));
 const badges=new Set(['T293','T296','T300','T308','T315','T323','T336','T345']);
 for(const l of progression.links) for(const id of l.required || []) assert.ok(badges.has(id)||id.startsWith('league-'), `${l.id}: ${id}`);
 for(const zone of ['cerulean','lavender','pewter','anne1','silph11','route22']) {
  run.progress.zone=zone;
  const view=progression.view(run).progress;
  for(const t of view.trainers) {
   const expected=progression.trainers.filter(other=>(other.policy?.blockedTrainers||[]).includes(t.id)&&!run.progress.won.includes(other.id)).map(other=>other.id);
   assert.deepEqual(t.blockers,expected);
  }
 }
 const t=progression.trainers.find(t=>t.id==='T29'),old=structuredClone(t.policy);
 try {
  Object.assign(t.policy,{mandatory:false,blockedConnections:[],blockedTrainers:[],blockedItems:[]});
  run.progress.zone='cerulean';run.progress.won=progression.trainers.filter(t=>t.id!=='T29').map(t=>t.id);
  progression.travel(run,'cerulean-route24');
  run.progress.zone='cerulean';t.policy.mandatory=true;
  assert.throws(()=>progression.travel(run,'cerulean-route24'),/blocking/);
 } finally {Object.assign(t.policy,old);}
});
