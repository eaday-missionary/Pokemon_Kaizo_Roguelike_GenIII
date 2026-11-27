'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Battle,Dex}=require('../dist/sim');
const {moveDisplay}=require('../local-move-display.cjs');
const reference=require('../local-data/firered-contact.json');
const dex=Dex.mod('gen3local'),contact=new Set(reference.contactMoveNumbers);
const moves=[...new Map(dex.moves.all().filter(m=>m.exists&&m.num>=1&&m.num<=354).map(m=>[m.num,m])).values()];
function fixture(ability,attack='Shadow Ball',reply='Splash') {
 const set={species:'Mew',level:50,gender:'M',ability,moves:[attack]};
 return new Battle({formatid:'gen3roguelike',seed:'gen3,25',p1:{team:[set]},p2:{team:[{...set,gender:'F',ability:'Run Away',moves:[reply]}]}});
}
test('all 354 FireRed move contact flags and card previews match original ROM data',()=>{
 assert.equal(moves.length,354);
 const b=fixture('Run Away');
 try {for(const move of moves) {
  assert.equal(!!move.flags.contact,contact.has(move.num),move.name);
  // Nature Power displays its called move; all supported environments call non-contact moves.
  assert.equal(moveDisplay(b,b.p1.active[0],b.p2.active[0],move.id).contact,contact.has(move.num),move.name);
 }}finally{b.destroy();}
});
test('all six contact abilities check the incoming move for every FireRed move',()=>{
 for(const ability of ['Poison Point','Static','Flame Body','Effect Spore','Cute Charm','Rough Skin']) {
  const b=fixture(ability);
  try {
   const holder=b.p1.active[0],attacker=b.p2.active[0];
   // Suppress FireRed's separate 1% multihit status-reflection glitch here.
   b.randomChance=(n,d)=>d!==100;b.random=()=>1;
   for(const move of moves) {
    attacker.status='';attacker.statusState={};delete attacker.volatiles.attract;attacker.hp=attacker.maxhp;
    b.runEvent('DamagingHit',holder,attacker,b.dex.getActiveMove(move.id),1);
    const expected=contact.has(move.num);
    const activated=ability==='Rough Skin'?attacker.hp<attacker.maxhp:ability==='Cute Charm'?!!attacker.volatiles.attract:!!attacker.status;
    assert.equal(activated,expected,`${ability}: ${move.name}`);
    assert.equal(holder.status,'',`${ability}: ${move.name} must affect the attacker`);
   }
  }finally{b.destroy();}
 }
});
test('using Shadow Ball cannot trigger the user Poison Point; incoming contact can',()=>{
 for(const reply of ['Splash','Shadow Ball','Tackle']) {
  const b=fixture('Poison Point','Shadow Ball',reply);
  try {
   b.randomChance=(n,d)=>d===3||d===100;
   b.makeChoices('move 1','move 1');
   assert.equal(b.p2.active[0].status,reply==='Tackle'?'psn':'',reply);
   assert.equal(b.p1.active[0].status,'');
   assert.equal(b.dex.moves.get('shadowball').flags.contact,undefined);
   if(reply==='Tackle') {
    const hit=b.log.findIndex(l=>l.startsWith('|move|p2')&&l.includes('Tackle'));
    const poison=b.log.findIndex(l=>l.startsWith('|-status|p2')&&l.includes('|psn'));
    assert.ok(poison>hit,'poison follows the incoming contact attack');
   }
  }finally{b.destroy();}
 }
});

test('contact abilities do not activate through Protect, Substitute, misses or immunity',()=>{
 for(const ability of ['Poison Point','Static','Flame Body','Effect Spore','Cute Charm','Rough Skin']) {
  for(const mode of ['protect','substitute','miss','immune']) {
   const b=fixture(ability,'Splash','Tackle');
   try {
    const holder=b.p1.active[0],attacker=b.p2.active[0];
    if(mode==='protect') holder.addVolatile('protect');
    if(mode==='substitute') holder.addVolatile('substitute');
    if(mode==='immune') holder.setType('Ghost');
    if(mode==='miss') {holder.boosts.evasion=6;attacker.boosts.accuracy=-6;}
    b.randomChance=(n,d)=>d===3||d===10;
    b.random=()=>1;
    const hp=attacker.hp;
    b.makeChoices('move 1','move 1');
    assert.equal(attacker.status,'',`${ability}: ${mode}`);
    assert.equal(!!attacker.volatiles.attract,false,`${ability}: ${mode}`);
    assert.equal(attacker.hp,hp,`${ability}: ${mode}`);
   }finally{b.destroy();}
  }
 }
});
