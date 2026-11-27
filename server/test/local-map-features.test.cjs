'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createWorld,makeSet}=require('../local-randomizer.cjs');
const {pack,unpack}=require('../local-save.cjs');
const p=require('../local-progression.cjs');
const {reward,teach,tmInfo}=require('../local-tms.cjs');
const {inventory}=require('../local-run.cjs');
function fixture(seed=42) {
 const world=createWorld(seed);
 return {id:'features',world,starters:[makeSet(world,'Bulbasaur',5)],selected:0,bag:{},knowledge:{},progress:{...p.state({}),rivalWon:true}};
}
test('all connections have visible portal dots within the view and retain original portal IDs',()=>{
 for(const l of p.links) {
  const [x,y,w,h]=p.zones[l.from].rect;
  assert.ok(l.point, l.id);
  assert.ok(l.point.x>=x&&l.point.x<=x+w&&l.point.y>=y&&l.point.y<=y+h,l.id);
 }
});
test('all town/city rest stops, Route 3 and Forest heal even with a legacy Forest lock',()=>{
 const run=fixture();run.progress.forestHealingLocked=true;
 run.playerState={hp:1,status:'psn',pp:{},experience:123};
 for(const zone of ['forest','pallet','viridian','pewter','route3','cerulean','vermilion','lavender','celadon','fuchsia','cinnabar','saffron','indigo']) {
  run.progress.zone=zone;assert.equal(p.view(run).progress.healingAvailable,true,zone);
  p.heal(run);assert.equal(run.playerState.fullHeal,true);assert.equal(run.playerState.experience,123);
 }
 run.progress.zone='moon1';assert.equal(p.view(run).progress.healingAvailable,false);
 assert.throws(()=>p.heal(run),/unavailable/);
});
test('Route 2 and Route 22 keep independent, repeatable wild mappings across save restoration',()=>{
 const run=fixture();
 for(const zone of ['route1','forest','south','route22']) {
  run.progress.zone=zone;assert.equal(p.view(run).progress.wildAvailable,true);
  const encounter=p.wildEncounter(run);assert.equal(encounter.wild,true);
  assert.ok([5,8].includes(encounter.team[0].level));
  assert.equal(new Set(Object.values(run.world.wildAreas[zone])).size,3);
 }
 const before=JSON.stringify(run.world.wildAreas);
 run.progress.zone='pewter';assert.equal(p.view(run).progress.wildAvailable,true);
 p.wildEncounter(run);assert.equal(JSON.stringify(run.world.wildAreas),before);
 assert.notDeepEqual(run.world.wildAreas.south,run.world.wildAreas.route22);
 const restored=unpack(pack(run));
 for(const zone of ['south','route22']) {restored.progress.zone=zone;for(let n=0;n<8;n++)p.wildEncounter(restored);}
 assert.equal(JSON.stringify(restored.world.wildAreas),before);
});
test('overworld TMs are absent from every map and cannot be collected by direct API actions',()=>{
 const run=fixture();
 for(const zone of Object.keys(p.zones)) {
  run.progress.zone=zone;assert.ok(p.view(run).progress.items.every(i=>i.type!=='TM'));
 }
 const tm=p.items.find(i=>i.type==='TM');assert.ok(tm);
 run.progress.zone=tm.zone;run.progress.won=p.trainers.map(t=>t.id);
 assert.throws(()=>p.collect(run,tm.id),/disabled/);
 assert.deepEqual(run.bag,{});
});
test('gym TM rewards are one-time, seeded, saved, and teach with PP continuity',()=>{
 let run=fixture();
 for(let seed=1;!tmInfo(run,'tm01').compatible;seed++) run=fixture(seed);
 const set=run.starters[0];
 const future=run.world.species.bulbasaur.learnset.find(m=>!set.moves.includes(m.move));assert.ok(future);
 run.world.tms[0]=future.move;run.world.rng.int=()=>0;
 const evolution=JSON.stringify(Object.values(run.world.species).map(s=>s.evolutions));
 reward(run,'T293');reward(run,'T293');assert.equal(run.bag.tm01,1);
 assert.equal(tmInfo(run,'tm01').canLearn,true);
 assert.equal(inventory(run).bag.find(i=>i.id==='tm01').tm.move,future.move);
 const original=set.moves[1];run.playerState={hp:5,status:'par',pp:{[original]:1},experience:100};
 const expectedHP=run.playerState.hp;
 assert.match(teach(run,'tm01',0),/learned/);assert.equal(set.moves[0],future.move);assert.equal(run.bag.tm01,0);
 assert.equal(run.playerState.hp,expectedHP);assert.equal(run.playerState.pp[original],1);assert.equal(run.playerState.status,'par');
 assert.equal(tmInfo(run,'tm01').canLearn,false);
 assert.throws(()=>teach(run,'tm01',0),/unavailable/);
 const restored=unpack(pack(run));assert.equal(restored.tmRewards.T293,'tm01');assert.equal(restored.starters[0].moves[0],future.move);
 assert.equal(JSON.stringify(Object.values(run.world.species).map(s=>s.evolutions)),evolution);
 const blocked=Array.from({length:50},(_,i)=>`tm${String(i+1).padStart(2,'0')}`).find(id=>!tmInfo(run,id).compatible);
 run.bag[blocked]=1;
 assert.equal(tmInfo(run,blocked).canLearn,false);assert.throws(()=>teach(run,blocked,0),/cannot learn/);assert.equal(run.bag[blocked],1);
 run.battleId='active';assert.throws(()=>teach(run,'tm02',0),/between battles/);
});
test('all eight gym leaders award one seeded TM; ordinary trainers and repeat finishes award none',()=>{
 const a=fixture(9),b=fixture(9),ids=['T293','T296','T300','T308','T315','T323','T336','T345'];
 reward(a,'T1');assert.deepEqual(a.bag,{});
 for(const id of ids) {reward(a,id);reward(a,id);reward(b,id);}
 assert.deepEqual(a.bag,b.bag);assert.deepEqual(a.tmRewards,b.tmRewards);
 assert.equal(Object.values(a.bag).reduce((a,b)=>a+b,0),8);
});

test('gym victory awards a TM through HTTP; teaching and reward history survive server restart',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {store}=require('../local-save.cjs'),{createServer}=require('../local-battle.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kaizo-tm-http-')),file=path.join(dir,'save.json');
 let run=fixture();
 for(let seed=1;;seed++) {
  const slot=unpack(pack(run)).world.rng.int(50);
  if(tmInfo(run,`tm${String(slot+1).padStart(2,'0')}`).compatible) break;
  run=fixture(seed);
 }
 run.pickedUp=true;run.progress.zone='gym';run.progress.won=p.trainers.filter(t=>t.id!=='T293').map(t=>t.id);
 const future=run.world.species.bulbasaur.learnset.find(m=>!run.starters[0].moves.includes(m.move)).move;
 const slot=unpack(pack(run)).world.rng.int(50),existing=run.world.tms.indexOf(future);
 if(existing>=0) [run.world.tms[existing],run.world.tms[slot]]=[run.world.tms[slot],run.world.tms[existing]];
 else run.world.tms[slot]=future;
 run.progress.parties.T293=[{...makeSet(run.world,'Caterpie',1),moves:['splash'],ability:'Run Away'}];
 // Party creation consumed world RNG; pin the expected reward's move after it.
 const rewardSlot=unpack(pack(run)).world.rng.int(50);run.world.tms[rewardSlot]=future;
 store(file).write(run,null);
 let server,origin;
 async function start(){server=createServer({saveFile:file});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;}
 async function close(){server.closeAllConnections();await new Promise(r=>server.close(r));}
 async function post(route,body,status=200){const res=await fetch(`${origin}/api/${route}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));return data;}
 try {
  await start();await fetch(`${origin}/api/resume`);
  const battle=await post('progression',{id:run.id,action:'battle',target:'T293'});
  await post('teach',{id:run.id,item:'tm01',slot:0},400);
  await post('choice',{id:battle.id,choice:'testwin'});
  let saved=await (await fetch(`${origin}/api/resume`)).json();
  assert.equal(saved.battle,null);
  const tm=saved.bag.find(i=>i.tm);assert.ok(tm);assert.equal(tm.count,1);assert.equal(tm.tm.move,future);assert.equal(tm.tm.canLearn,true);
  await post('choice',{id:battle.id,choice:'testwin'},400);
  saved=await post('teach',{id:run.id,item:tm.id,slot:0});
  assert.equal(saved.starters[0].moves[0],tm.tm.moveName);assert.ok(!saved.bag.some(i=>i.id===tm.id));
  await close();await start();
  saved=await (await fetch(`${origin}/api/resume`)).json();
  assert.equal(saved.starters[0].moves[0],tm.tm.moveName);assert.ok(!saved.bag.some(i=>i.id===tm.id));
  assert.equal(store(file).read().run.tmRewards.T293,tm.id);
 } finally {if(server?.listening)await close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('TM test list contains only compatible TMs, including known moves, without changing saved data',()=>{
 let run=fixture();const {tmLearnset}=require('../local-tms.cjs');
 for(let seed=1;!tmInfo(run,'tm01').compatible;seed++) run=fixture(seed);
 run.world.tms[0]=run.starters[0].moves[0];
 const before=JSON.stringify(pack(run));
 const list=tmLearnset(run);
 assert.ok(list.some(tm=>tm.id==='tm01' && !tm.canLearn));
 assert.deepEqual(inventory(run).tmLearnset,list);
 assert.ok(list.every(tm=>tm.compatible && run.world.tms.includes(tm.move)));
 assert.equal(JSON.stringify(pack(run)),before);
});
test('randomized overworld items never roll TMs and saved uncollected TM loot is replaced',()=>{
 const run=fixture(), {randomItem}=require('../local-randomizer.cjs');
 for(let n=0;n<5000;n++) assert.doesNotMatch(randomItem(run.world),/^TM\d+/i);
 const item=p.items.find(i=>i.type!=='TM');
 run.progress.zone=item.zone;run.progress.won=p.trainers.map(t=>t.id);
 run.progress.loot[item.id]='TM01';
 p.collect(run,item.id);
 assert.doesNotMatch(run.progress.loot[item.id],/^TM\d+/i);
 assert.equal(run.bag.tm01,undefined);
});

test('50% TM compatibility is seeded, balanced, independent of learnsets and stable after reload',()=>{
 const run=fixture();let yes=0;
 for(let seed=0;seed<2000;seed++) {run.world.seed=seed;yes+=Number(tmInfo(run,'tm01').compatible);}
 assert.ok(yes>900 && yes<1100,`learnable: ${yes}/2000`);
 const before=Array.from({length:50},(_,i)=>tmInfo(run,`tm${String(i+1).padStart(2,'0')}`).compatible);
 const state=String(run.world.rng.state);
 run.world.species.bulbasaur.learnset=[];
 run.starters[0].species='Charmander';
 const restored=unpack(pack(run));
 assert.deepEqual(Array.from({length:50},(_,i)=>tmInfo(restored,`tm${String(i+1).padStart(2,'0')}`).compatible),before);
 assert.equal(String(run.world.rng.state),state);
});
test('starter held items exclude TMs and legacy held TMs return to the selected bag on reload',()=>{
 const {pools}=require('../local-randomizer.cjs');
 assert.ok(pools.starter.every(item=>!/^tm\d+$/i.test(item.id)));
 const run=fixture();run.starters[0].item='TM01';run.world.starters[0].item='TM02';
 const restored=unpack(pack(run));
 assert.equal(restored.starters[0].item,'');assert.equal(restored.world.starters[0].item,'');
 assert.equal(restored.bag.tm01,1);
 assert.equal(unpack(pack(restored)).bag.tm01,1);
});

test('all dungeon entrances permit unlimited visits, including legacy visited histories',()=>{
 const run=fixture();run.progress.won=p.trainers.map(t=>t.id);
 run.progress.visitedDungeons=[...new Set(Object.values(p.zones).filter(z=>z.kind==='dungeon').map(z=>z.area)),'tower-rival','tower-rescue'];
 const entrances=p.links.filter(l=>p.zones[l.to].kind==='dungeon' && p.zones[l.from].area!==p.zones[l.to].area);
 assert.ok(entrances.length>10);
 for(const link of entrances) for(let visit=0;visit<4;visit++) {
  run.progress.zone=link.from;
  assert.equal(p.view(run).progress.links.find(l=>l.id===link.id).unavailable,false,link.id);
  p.travel(run,link.id);assert.equal(run.progress.zone,link.to);
  assert.ok(!p.view(run).progress.warnings.some(w=>/entry|entries/i.test(w)));
 }
});
test('Celadon Rocket Grunt has two seeded level-30 Pokemon, no atlas marker, and no rematch',()=>{
 const a=fixture(47),b=fixture(47),id='celadon-rocket-grunt';
 a.progress.zone=b.progress.zone='celadon';
 const t=p.view(a).progress.trainers.find(t=>t.id===id);
 assert.equal(t.mapOnly,true);assert.equal(t.x,undefined);assert.equal(t.numPokemon,2);
 assert.deepEqual(t.effectiveLevels,[30,30]);assert.equal(t.policy.mandatory,false);
 const first=p.encounter(a,id),second=p.encounter(b,id);
 assert.deepEqual(first.team.map(m=>m.level),[30,30]);assert.deepEqual(first.team,second.team);
 const before=String(a.world.rng.state);assert.deepEqual(p.encounter(a,id).team,first.team);assert.equal(String(a.world.rng.state),before);
 const restored=unpack(pack(a));assert.deepEqual(p.encounter(restored,id).team,first.team);
 a.progress.won.push(id);assert.throws(()=>p.encounter(a,id),/Rematches/);
 a.progress.zone='route7';assert.throws(()=>p.encounter(a,id),/unavailable/);
});

test('Saffron keeps only its door and League approach includes the three northern hidden items',()=>{
 const links=p.links.filter(l=>l.from==='saffronGym'||l.to==='saffronGym');
 assert.deepEqual(links.map(l=>l.id).sort(),['Saffron Gym:0:a','Saffron Gym:0:b']);
 const ids=require('../../kaizo-map-game/data/map-ids.json').items;
 for(const id of ['I214','I215','I216']) {
  const item=p.items.find(i=>i.id===id);assert.equal(item.zone,'leagueApproach');
  assert.equal(item.x,ids[id].x);assert.equal(item.y,ids[id].y);
 }
 const run=fixture();run.progress.zone='celadon';
 run.progress.won=p.trainers.filter(t=>t.id!=='celadon-rocket-grunt').map(t=>t.id);
 assert.ok(p.view(run).progress.links.find(l=>l.id==='Rocket Hideout:0:a').blockers.length);
 run.progress.won.push('celadon-rocket-grunt');
 assert.equal(p.view(run).progress.links.find(l=>l.id==='Rocket Hideout:0:a').blockers.length,0);
});

test('Champion level 95 slot retains the exact lab rival starter across saves and cached parties',()=>{
 for(const selected of [0,1,2]) {
  const run=fixture(73);run.selected=selected;
  run.starters=run.world.starters.map(s=>makeSet(run.world,s.species,5));
  run.rivals=run.world.starters.map(s=>makeSet(run.world,s.species,8));
  run.progress.zone='champion';
  const starter=run.rivals[(selected+1)%3].species;
  const encounter=p.encounter(run,'league-champion');
  assert.equal(encounter.team.at(-1).level,95);assert.equal(encounter.team.at(-1).species,starter);
  const restored=unpack(pack(run)),rng=restored.world.rng.state;
  assert.deepEqual(p.encounter(restored,'league-champion').team,encounter.team);
  assert.equal(restored.world.rng.state,rng);
  restored.progress.parties['league-champion'].at(-1).species=starter==='Mew'?'Ditto':'Mew';
  assert.equal(p.encounter(restored,'league-champion').team.at(-1).species,starter);
 }
});

test('every rival fight carries a persistent roster with the lab starter in its highest-level slot',()=>{
 const ids=['T6','T29','T79','T133','T268','T7','league-champion'];
 for(const order of [ids,[...ids].reverse()]) {
  let run=fixture(177);run.progress.won=p.trainers.filter(t=>!ids.includes(t.id)).map(t=>t.id);
  run.rivals=run.world.starters.map(s=>makeSet(run.world,s.species,8));
  const starter=run.rivals[1],members=[];
  for(const id of order) {
   const trainer=p.trainers.find(t=>t.id===id);run.progress.zone=trainer.zone;
   const team=p.encounter(run,id).team,levels=trainer.effectiveLevels,ace=levels.lastIndexOf(Math.max(...levels));
   assert.deepEqual(team.map(m=>m.level),levels);
   for(const key of ['species','ability','nature','ivs','gender']) assert.deepEqual(team[ace][key],starter[key],`${id} ${key}`);
   const others=team.filter((_,i)=>i!==ace);
   for(let i=0;i<others.length;i++) {
    const identity=Object.fromEntries(['species','ability','nature','ivs','gender'].map(k=>[k,others[i][k]]));
    if(members[i]) assert.deepEqual(identity,members[i],id);else members[i]=identity;
   }
   const rng=run.world.rng.state;
   run=unpack(pack(run));assert.deepEqual(p.encounter(run,id).team,team);assert.equal(run.world.rng.state,rng);
  }
 }
});

test('optional wild encounters cycle all three saved species independently per area across reloads',()=>{
 let run=fixture(241);
 const slots=['pidgey','rattata','caterpie'],levels=new Set();
 for(let turn=0;turn<9;turn++) {
  for(const zone of ['route1','forest','south','route22']) {
   run.progress.zone=zone;
   const mon=p.wildEncounter(run).team[0];
   const expected=run.world.wildAreas[zone][slots[turn%3]];
   assert.equal(mon.species.toLowerCase().replace(/[^a-z0-9]/g,''),expected,`${zone} turn ${turn}`);
   assert.ok([5,8].includes(mon.level));levels.add(mon.level);
   // Reload after every encounter to verify the next slot is persisted.
   run=unpack(pack(run));
  }
 }
 assert.deepEqual([...levels].sort(),[5,8]);
 run.progress.zone='south';const first=p.wildEncounter(run).team[0];
 run.progress.zone='pewter';const second=p.wildEncounter(run).team[0];
 run.progress.zone='south';const third=p.wildEncounter(run).team[0];
 assert.equal(new Set([first.species,second.species,third.species]).size,3,'Route 2 north and south share the rotation');
 run.progress.zone='south';assert.equal(p.wildEncounter(run).team[0].species,first.species);
});
