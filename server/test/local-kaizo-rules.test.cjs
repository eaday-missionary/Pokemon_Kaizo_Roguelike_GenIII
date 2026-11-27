'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Dex } = require('../dist/sim');
const { createWorld, makeSet, settings, trainerSpecies } = require('../local-randomizer.cjs');
const { createKaizoBattle, advanceBot } = require('../local-battle.cjs');
const { bannedMoves, moveRestriction, allowedHeldItem } = require('../local-kaizo-rules.cjs');
const { chooseBag } = require('../local-bag.cjs');
const { equip } = require('../local-run.cjs');
const dex = Dex.mod('gen3local');
function fixture() {
 const world = createWorld(99);
 const player = {...makeSet(world,'Mew',29),ability:'Run Away',item:'Leftovers',moves:['recover','splash','mimic','metronome']};
 const foe = {...makeSet(world,'Mew',29),ability:'Run Away',item:'Leftovers',moves:['splash']};
 return {world,starters:[player],rivals:[foe,foe,foe],selected:0,bag:{},knowledge:{}};
}
test('every FRLG-applicable banned move in the reference is player-only, in every encounter type',()=>{
 const reference = fs.readFileSync(require.resolve('../local-data/ironmon-banned-moves-source.md'),'utf8').split('## Kaizo IronMon Ruleset')[1].split('## Super Kaizo')[0];
 const ids = [...reference.matchAll(/^\|\s*([^|]+)\|[^|]+\|\s*([^|]+)\|/gm)]
  .filter(m=> /^(I|II|III)\s*-/.test(m[2].trim()))
  .map(m=>dex.moves.get(m[1].trim()).id);
 assert.deepEqual([...bannedMoves].sort(),ids.sort());
 for (const encounter of [{},{wild:true},{trainerId:'T1'}]) {
  const battle = createKaizoBattle(fixture(),encounter);
  try {
   for (const id of bannedMoves) {
    assert.ok(moveRestriction(battle,battle.p1.active[0],id),id);
    assert.equal(moveRestriction(battle,battle.p2.active[0],id),'',id);
   }
   const p=battle.p1.active[0]; p.hp=Math.floor(p.maxhp/2); const hp=p.hp;
   assert.equal(battle.choose('p1','move 1'),true); advanceBot(battle);
   assert.equal(p.hp,hp,'engine rejects Recover even if the HTTP/UI checks are bypassed');
   assert.ok(battle.log.some(line=>line.includes('Banned player move')));
  } finally {battle.destroy();}
 }
});
test('banned bag items and held items cannot activate, including stolen/restored items; normal simulation is unaffected',()=>{
 const run=fixture(), battle=createKaizoBattle(run);
 try {
  const p=battle.p1.active[0]; assert.equal(p.item,'');
  for (const id of ['leftovers','souldew','everstone','luckyegg','sacredash','choiceband','kingsrock']) {
   assert.equal(allowedHeldItem(id),false,id);
   run.bag[id]=1; assert.throws(()=>equip(run,id),/Only consumable/);
   p.setItem(id); assert.equal(p.ignoringItem(),true,id);
  }
  for (const id of ['blueflute','yellowflute','redflute','pokeflute','revive','maxrevive','revivalherb','xattack','direhit','guardspec']) {
   run.bag[id]=1; assert.throws(()=>chooseBag(battle,id,0),/banned/,id);
  }
  p.setItem('leftovers'); p.hp=Math.floor(p.maxhp/2); const hp=p.hp;
  battle.choose('p1','move 2'); advanceBot(battle); assert.equal(p.hp,hp);
  assert.equal(moveRestriction({kaizo:false},p,'recover'),'');
  assert.equal(allowedHeldItem('Lum Berry'),true);
 } finally {battle.destroy();}
});
test('seeded evolution graph follows UPR growth/cycle/stage rules, with no original-stage destination restriction',()=>{
 assert.equal(settings.evolutionStageLimit,10);
 assert.equal(settings.evolutionSimilarStrength,true); assert.equal(settings.evolutionSameTyping,true); assert.equal(settings.evolutionForceChange,true);
 let evolvingTarget=false, terminalTarget=false, longChain=false;
 for (const seed of [1,2,3,4,5]) {
  const world=createWorld(seed), before=JSON.stringify(Object.values(world.species).map(s=>s.evolutions));
  const depth=(id,seen=new Set())=>{
   assert.ok(!seen.has(id),'no cycles');
   const next=new Set([...seen,id]), edges=world.species[id].evolutions;
   return 1+Math.max(0,...edges.map(e=>depth(e.target,next)));
  };
  for (const s of Object.values(world.species)) {
   assert.equal(s.evolutions.length,dex.species.get(s.id).evos.length);
   assert.equal(new Set(s.evolutions.map(e=>e.target)).size,s.evolutions.length);
   const d=depth(s.id); assert.ok(d<=10); if(d>3) longChain=true;
   for (const e of s.evolutions) {
    assert.equal(world.species[e.target].growth,s.growth);
    assert.ok(!dex.species.get(s.id).evos.includes(dex.species.get(e.target).name));
    if(dex.species.get(e.target).evos.length) evolvingTarget=true; else terminalTarget=true;
   }
  }
  const player=makeSet(world,'Bulbasaur',100); assert.equal(player.species,'Bulbasaur');
  assert.equal(trainerSpecies(world,'Bulbasaur',29),'Bulbasaur');
  const final=trainerSpecies(world,'Bulbasaur',30); assert.equal(world.species[dex.species.get(final).id].evolutions.length,0);
  const run=fixture(); run.world=world; run.starters[0]=makeSet(world,'Bulbasaur',30);
  run.rivals=Array(3).fill(makeSet(world,'Bulbasaur',30));
  const b=createKaizoBattle(run);
  try {assert.equal(b.p1.active[0].species.id,'bulbasaur');assert.equal(world.species[b.p2.active[0].species.id].evolutions.length,0);} finally {b.destroy();}
  assert.equal(JSON.stringify(Object.values(world.species).map(s=>s.evolutions)),before,'battles never reroll mappings');
 }
 assert.ok(evolvingTarget && terminalTarget && longChain);
});

test('every Gen III move matches the FireRed Kaizo ban table, without importing other rulesets',()=>{
 const reference=fs.readFileSync(require.resolve('../local-data/ironmon-banned-moves-source.md'),'utf8').split('## Kaizo IronMon Ruleset')[1].split('## Super Kaizo')[0];
 const expected=new Set([...reference.matchAll(/^\|\s*([^|]+)\|[^|]+\|\s*([^|]+)\|/gm)]
  .filter(m=>/^(I|II|III)\s*-/.test(m[2].trim())).map(m=>dex.moves.get(m[1].trim()).id));
 const battle=createKaizoBattle(fixture());
 try {
  const p=battle.p1.active[0];
  for (const move of dex.moves.all().filter(m=>m.num>0 && m.num<=354)) {
   assert.equal(!!moveRestriction(battle,p,move.id),expected.has(move.id),move.name);
   assert.equal(moveRestriction({...battle,kaizo:false},p,move.id),'',move.name);
  }
  for(const id of ['aeroblast','irontail','mimic','snatch','metronome','teleport','whirlpool','dive']) assert.equal(moveRestriction(battle,p,id),'',id);
 } finally {battle.destroy();}
});
test('Aeroblast and Iron Tail are legal moves with a separate, explicit Huge/Pure Power restriction',()=>{
 const run=fixture();run.starters[0]={...makeSet(run.world,'Espeon',29),ability:'Huge Power',moves:['aeroblast','irontail','psychic','splash']};
 const battle=createKaizoBattle(run);
 try {
  const p=battle.p1.active[0];
  assert.equal(dex.moves.get('aeroblast').category,'Physical');
  assert.equal(dex.moves.get('irontail').category,'Physical');
  for(const ability of ['hugepower','purepower']) {
   p.ability=ability;
   for(const id of ['aeroblast','irontail']) {
    assert.equal(bannedMoves.has(id),false);
    assert.match(moveRestriction(battle,p,id),/physical attacks are restricted/);
    assert.equal(moveRestriction(battle,battle.p2.active[0],id),'');
   }
   assert.equal(moveRestriction(battle,p,'psychic'),'');
  }
  p.ability='runaway';
  for(const id of ['aeroblast','irontail']) assert.equal(moveRestriction(battle,p,id),'');
 } finally {battle.destroy();}
});
