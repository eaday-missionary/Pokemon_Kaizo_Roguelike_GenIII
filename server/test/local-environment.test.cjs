"use strict";
const test=require('node:test'),assert=require('node:assert/strict');
const {Battle,Dex}=require('../dist/sim');
const {location}=require('../local-terrain.cjs');
const {snapshot,createKaizoBattle}=require('../local-battle.cjs');
const {renderDialogue}=require('../local-dialogue.cjs');
const {createWorld,makeSet}=require('../local-randomizer.cjs');
const {useOutsideItem}=require('../local-run.cjs');
const {pack,unpack}=require('../local-save.cjs');
const progression=require('../local-progression.cjs');
function battle(terrain) {
 const set={species:'Mew',ability:'Run Away',level:50,moves:['Nature Power','Secret Power','Camouflage','Splash']};
 const b=new Battle({format:{...Dex.formats.get('gen3roguelike'),ruleset:[]},seed:'gen3,123',p1:{name:'Player',team:[set]},p2:{name:'Opponent',team:[set]}});
 b.battleLocation={zone:'test',name:'Test area',terrain};
 return b;
}
function run() {
 const world=createWorld(42);
 return {rivals:[makeSet(world,'Mew',50),makeSet(world,'Mew',50),makeSet(world,'Mew',50)],world,starters:[makeSet(world,'Mew',50,{moves:['Tackle','Splash']})],selected:0,bag:{ppmax:2,ppup:4},knowledge:{},progress:{...progression.state({}),rivalWon:true,zone:'moon1'}};
}
test('every map floor has an environment; laboratory, caves, interiors, outdoor routes and sea routes resolve distinctly',()=>{
 const r=run();
 for(const zone of Object.keys(progression.zones)) {r.progress.zone=zone;assert.ok(['indoor','outdoor','cave','water'].includes(location(r).terrain),zone);}
 for(const [zone,terrain] of Object.entries({moonB2main:'cave',seaB4:'cave',rock1:'cave',victory3:'cave',forest:'outdoor',route1:'outdoor',safariEast:'outdoor',cerulean:'outdoor',route19:'water',route20west:'water',route21:'water',anneDeck:'water',anne1:'indoor',gym:'indoor',power:'indoor',underground56:'indoor',tower2:'indoor',silph11:'indoor',champion:'indoor'})) {
  r.progress.zone=zone;assert.equal(location(r).terrain,terrain,zone);
 }
 r.progress.rivalWon=false;assert.equal(location(r).zone,'lab');
});
test('Nature Power, Secret Power and Camouflage use all four map environments for either side',()=>{
 const expected={indoor:['Swift','Normal','par'],outdoor:['Razor Leaf','Grass','slp'],cave:['Shadow Ball','Rock','flinch'],water:['Surf','Water','atk']};
 for(const [terrain,[move,type,effect]] of Object.entries(expected)) for(const side of ['p1','p2']) {
  const b=battle(terrain);
  try {
   const p=b[side].active[0],target=p.side.foe.active[0];
   p.hp=p.maxhp=target.hp=target.maxhp=9999;
   b.actions.useMove('naturepower',p,target);
   assert.ok(b.log.some(l=>l.startsWith(`|move|${p.getSlot()}:`)&&l.includes(`|${move}|`)),terrain);
   const preview=snapshot(b)[side==='p1'?'player':'opponent'][0].moves[0];
   assert.equal(preview.calledMove,move);assert.ok(preview.power>0);
   target.clearStatus();target.volatiles={};
   b.randomChance=()=>true; b.random=(min,max)=>max===undefined?0:min;
   b.actions.useMove('secretpower',p,target);
   if(effect==='atk') assert.equal(target.boosts.atk,-1);
   else if(effect==='flinch') assert.ok(target.volatiles.flinch);
   else assert.equal(target.status,effect);
   b.actions.useMove('camouflage',p,p);assert.deepEqual(p.getTypes(),[type]);
   assert.equal(b.field.terrain,'');
  } finally {b.destroy();}
 }
});
test('map location and terrain survive deterministic battle restoration without following later navigation',()=>{
 const r=run(),encounter={seed:'gen3,123',location:location(r)};
 const checkpoint=pack(r),a=createKaizoBattle(r,encounter),restored=unpack(checkpoint),b=createKaizoBattle(restored,encounter);
 try {
  r.progress.zone='route19';
  assert.deepEqual(snapshot(a).location,{zone:'moon1',name:progression.zones.moon1.name,terrain:'cave'});
  assert.deepEqual(snapshot(a).log.filter(l=>!l.startsWith('|t:|')),snapshot(b).log.filter(l=>!l.startsWith('|t:|')));
  assert.deepEqual(snapshot(a).location,snapshot(b).location);
 } finally {a.destroy();b.destroy();}
});
test('PP Up and PP Max increase current and maximum PP, persist across saves and encounters, and reject invalid uses',()=>{
 const r=run();r.starters[0].moves=['Tackle','Sketch'];
 r.playerState={hp:20,status:'par',statusState:{},pp:{tackle:2},experience:1000};
 useOutsideItem(r,'ppup',0);assert.equal(r.playerState.pp.tackle,9);
 assert.equal(r.starters[0].localPPUps.tackle,1);
 useOutsideItem(r,'ppmax',0);assert.equal(r.playerState.pp.tackle,23);assert.equal(r.bag.ppmax,1);
 assert.equal(r.playerState.hp,20);assert.equal(r.playerState.status,'par');
 const restored=unpack(pack(r)),b=createKaizoBattle(restored,{seed:'gen3,4'});
 try {assert.equal(b.p1.active[0].baseMoveSlots[0].maxpp,56);assert.equal(b.p1.active[0].baseMoveSlots[0].pp,23);} finally {b.destroy();}
 assert.throws(()=>useOutsideItem(r,'ppmax',0),/effect/);
 assert.throws(()=>useOutsideItem(r,'ppup',1),/effect/);
 assert.throws(()=>useOutsideItem(r,'ppup',4),/move/);
 r.bag.potion=1;assert.throws(()=>useOutsideItem(r,'potion',0),/outside/);
 r.battleId='active';assert.throws(()=>useOutsideItem(r,'ppup',0),/between/);
 assert.equal(r.bag.ppmax,1);
});
test('delayed attacks render real move names instead of the imported move-zero placeholder',()=>{
 for(const move of ['Future Sight','Doom Desire']) {
  const text=renderDialogue(['|move|p1a: Primeape|Dragon Breath|p2a: Aerodactyl','|move|p2a: Aerodactyl|Sacred Fire|p1a: Primeape',`|-end|p2a: Aerodactyl|move: ${move}`]).map(e=>e.text).join(' ');
  assert.ok(text.includes(move.toUpperCase()));assert.ok(!text.includes('$'));assert.ok(text.includes('Foe AERODACTYL took the'));
 }
});

test('outside item API and active map battles retain PP upgrades, location and turn history after restart',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {store}=require('../local-save.cjs'),{createServer}=require('../local-battle.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kaizo-environment-')),file=path.join(dir,'save.json');
 const r=run();r.id='environment-http';r.pickedUp=true;r.progress.zone='gym';
 r.progress.won=progression.trainers.filter(t=>t.id!=='T293').map(t=>t.id);
 r.starters[0].moves=['Tackle','Secret Power'];r.starters[0].ability='Run Away';
 r.progress.parties.T293=[{...makeSet(r.world,'Mew',50),moves:['Splash'],ability:'Run Away'}];
 store(file).write(r,null);
 let server,origin;
 async function start(){server=createServer({saveFile:file});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;}
 async function close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 async function post(route,body,status=200){const res=await fetch(`${origin}/api/${route}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const value=await res.json();assert.equal(res.status,status,JSON.stringify(value));return value;}
 try {
  await start();await fetch(`${origin}/api/resume`);
  const result=await post('use-item',{id:r.id,item:'ppmax',slot:0});
  assert.equal(result.bag.find(i=>i.id==='ppmax').count,1);
  assert.ok(result.bag.find(i=>i.id==='ppmax').outsideUse);
  const battle=await post('progression',{id:r.id,action:'battle',target:'T293'});
  assert.equal(battle.location.zone,'gym');assert.equal(battle.location.terrain,'indoor');assert.equal(battle.player[0].moves[0].maxpp,56);
  await post('use-item',{id:r.id,item:'ppup',slot:1},400);
  const turn=await post('choice',{id:battle.id,choice:'move 2'});
  await close();await start();
  const saved=await (await fetch(`${origin}/api/resume`)).json();
  assert.deepEqual(saved.battle.location,turn.location);assert.deepEqual(saved.battle.log.filter(l=>!l.startsWith('|t:|')),turn.log.filter(l=>!l.startsWith('|t:|')));
  assert.equal(saved.battle.player[0].moves[0].maxpp,56);
  assert.equal(saved.battle.opponent[0].stats,undefined);assert.ok(saved.battle.opponent[0].bst>0);
 } finally {if(server?.listening) await close();fs.rmSync(dir,{recursive:true,force:true});}
});
