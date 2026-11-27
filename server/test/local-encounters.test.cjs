'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PRNG } = require('../dist/sim/prng');
const { createServer, createBattle } = require('../local-battle.cjs');

test('FireRed LCG output, modulo ranges and cloning match the reference formula', () => {
 const rng = new PRNG('gen3,12345');
 let state = 12345;
 for (let i=0;i<1000;i++) {
  state = Number((BigInt(state)*0x41c64e6dn+0x6073n)&0xffffffffn);
  assert.equal(rng.random(100),(state>>>16)%100);
 }
 const clone=rng.clone();
 for(let i=0;i<100;i++) assert.equal(rng.random(2,6),clone.random(2,6));
});

test('Headbutt flinches sometimes, with the FireRed secondary boundary and Serene Grace', () => {
 for (const [ability,expected] of [['Limber',31],['Serene Grace',61]]) {
  const battle=createBattle([{species:'Persian',ability,moves:['Headbutt'],customStats:{spe:300}}],
   [{species:'Snorlax',ability:'Immunity',moves:['Splash'],customStats:{hp:9999,spe:1}}]);
  try {
   const source=battle.p1.active[0],target=battle.p2.active[0];
   let count=0;
   for(let roll=0;roll<100;roll++) {
    const move=battle.dex.getActiveMove('headbutt');
    battle.singleEvent('ModifyMove',battle.dex.abilities.get(ability),{},source,target,move,move);
    const original=battle.random;
    battle.random=()=>roll;
    delete target.volatiles.flinch;
    battle.actions.secondaries([target],source,move,move);
    if(target.volatiles.flinch) count++;
    battle.random=original;
   }
   assert.equal(count,expected);
  } finally {battle.destroy();}
 }
});

test('starter totals, Route 1 start, repeatable wild replacement/run and trainer test wins through HTTP', async () => {
 const server=createServer({saveFile:false});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin=`http://127.0.0.1:${server.address().port}`;
 async function post(route,body) {
  const response=await fetch(`${origin}/api/${route}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();assert.equal(response.status,200,JSON.stringify(result));return result;
 }
 try {
  const run=await post('run',{});
  for(const mon of run.starters) {assert.ok(mon.stats.hp>0);assert.notDeepEqual(mon.stats,mon.baseStats);}
  await post('starter',{id:run.id,index:0});
  let battle=await post('encounter',{id:run.id});
  await post('choice',{id:battle.id,choice:'testwin'});
  let view=await post('progression',{id:run.id,action:'view'});
  assert.equal(view.progress.zone,'route1');
  const species=new Set(),levels=new Set();
  for(let i=0;i<24;i++) {
   battle=await post('progression',{id:run.id,action:'wild'});
   assert.equal(battle.wild,true);assert.equal(battle.team.length,1);
   species.add(battle.opponent[0].name);levels.add(battle.opponent[0].level);
   const catchIt=i%2===0;
   await post('choice',{id:battle.id,choice:catchIt?'catch':'run'});
   view=await post('progression',{id:run.id,action:'view'});
   assert.equal(view.progress.lost,false);assert.equal(view.progress.won.length,0);
   if(catchIt) assert.equal(view.starters[0].species,battle.opponent[0].name);
  }
  assert.equal(species.size,3);assert.deepEqual([...levels].sort(),[5,8]);
  await post('progression',{id:run.id,action:'travel',target:'route1-viridian'});
  await post('progression',{id:run.id,action:'heal'});
  await post('progression',{id:run.id,action:'travel',target:'viridian-route2'});
  await post('progression',{id:run.id,action:'travel',target:'Viridian Forest:0:a'});
  battle=await post('progression',{id:run.id,action:'battle',target:'T1'});
  assert.equal(battle.opponentTeam.length,2);assert.equal(battle.opponent[0].level,9);
  await post('choice',{id:battle.id,choice:'testwin'});
  view=await post('progression',{id:run.id,action:'view'});
  assert.ok(view.progress.won.includes('T1'));
 } finally {server.closeAllConnections();await new Promise(r=>server.close(r));}
});
