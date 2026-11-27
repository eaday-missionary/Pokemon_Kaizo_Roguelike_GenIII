'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Battle,Dex}=require('../dist/sim');
const {scoreMoves,chooseMove,damageEstimate}=require('../local-ai.cjs');
const progression=require('../local-progression.cjs');
const source=require('../local-data/firered-ai.json');
const mon=extra=>({species:'Mew',ability:'Run Away',level:50,moves:['Splash'],...extra});
function fixture(moves,target={}) {
 return new Battle({formatid:'gen3roguelike',seed:'gen3,42',p1:{team:[mon(target)]},p2:{team:[mon({moves})]}});
}
test('all atlas trainers resolve source AI flags; rivals/leaders use smart scripts and ordinary trainers use their own flags',()=>{
 assert.equal(progression.trainers.length,351);
 for(const t of progression.trainers) assert.equal(t.aiProfile.flags,['victory1','victory3'].includes(t.zone)?7:t.zone==='victory2'?1:source.trainers[t.aiProfile.sourceTrainer].flags,t.id);
 for(const id of ['T6','T7','T29','T79','T133','T268','T293','T296','T300','T308','T315','T323','T336','T345']) assert.equal(progression.trainers.find(t=>t.id===id).aiProfile.flags,7,id);
 assert.equal(progression.trainers.find(t=>t.id==='T1').aiProfile.flags,1);
 // FireRed deliberately gives the two Rocket Giovanni encounters basic AI.
 for(const id of ['T132','T278']) assert.equal(progression.trainers.find(t=>t.id===id).aiProfile.flags,1);
});
test('original bad-move checks reject immunity; smart scripts distinguish damage, status and recovery',()=>{
 const b=fixture(['Tackle','Thunderbolt','Growl','Recover']);
 try {
  const basic=scoreMoves(b,1),smart=scoreMoves(b,7);
  assert.deepEqual(basic.map(m=>m.score),[100,100,100,100]);
  assert.ok(smart[1].score>smart[0].score);
  assert.ok(smart[1].score>smart[3].score);
  b.p1.active[0].setType('Ghost');
  assert.ok(scoreMoves(b,1)[0].score<scoreMoves(b,1)[1].score);
  b.p1.active[0].hp=1;
  assert.ok(scoreMoves(b,7)[1].score>100,'try-to-faint rewards a finishing attack');
 } finally {b.destroy();}
});
test('all 354 moves run through FireRed basic and smart scripts without mutating battle state',()=>{
 const dex=Dex.mod('gen3local');
 const seen=new Set();
 for(const move of dex.moves.all().filter(m=>m.exists&&m.num>0&&m.num<=354)) {
  if(seen.has(move.num))continue;seen.add(move.num);
  const b=fixture([move.id]);
  try {
   const before={log:[...b.log],hp:b.p1.active[0].hp,pp:b.p2.active[0].moveSlots[0].pp,status:b.p1.active[0].status,boosts:{...b.p1.active[0].boosts}};
   scoreMoves(b,1);scoreMoves(b,7);
   assert.equal(chooseMove(b),'move 1');
   assert.deepEqual({log:b.log,hp:b.p1.active[0].hp,pp:b.p2.active[0].moveSlots[0].pp,status:b.p1.active[0].status,boosts:b.p1.active[0].boosts},before,move.name);
  } finally {b.destroy();}
 }
 assert.equal(seen.size,354);
});
test('AI decisions replay deterministically and never read the player choice',()=>{
 const a=fixture(['Tackle','Thunderbolt','Growl','Recover']),b=fixture(['Tackle','Thunderbolt','Growl','Recover']);
 const original=Object.getOwnPropertyDescriptor(a.p1,'choice');
 try {
  Object.defineProperty(a.p1,'choice',{get(){throw Error('AI read the player choice');}});
  for(let n=0;n<20;n++)assert.equal(chooseMove(a),chooseMove(b));
 } finally {Object.defineProperty(a.p1,'choice',original);a.destroy();b.destroy();}
});
test('AI damage estimates use the FireRed base-power formula and do not spend battle RNG',()=>{
 const b=fixture(['Thunderbolt']);
 try {
  const seed=b.prng.getSeed(),user=b.p2.active[0],target=b.p1.active[0],move=b.dex.moves.get('Thunderbolt');
  const expected=Math.floor(Math.floor((Math.floor(2*user.level/5)+2)*95*user.storedStats.spa/target.storedStats.spd)/50)+2;
  assert.equal(damageEstimate(b,user,target,move),expected);
  assert.equal(b.prng.getSeed(),seed);
 } finally {b.destroy();}
});
