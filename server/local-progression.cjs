'use strict';

// Read the existing atlas literals, rather than maintaining a second marker dataset.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { randomTrainer, randomItem, makeSet, randomWild, movesAtLevel } = require('./local-randomizer.cjs');
const { inventory, allowedHeldItem, itemName, equip } = require('./local-run.cjs');
const root = path.resolve(__dirname, '..');
function literal(file, name) {
 const source = fs.readFileSync(path.join(root, 'kaizo-map-game/src/data', file), 'utf8');
 const code = source.replace(/^import .*;\s*$/mg, '').replace(/export const (\w+)(?:\s*:\s*[^=]+)?\s*=/g, 'const $1 =');
 return JSON.parse(vm.runInNewContext(`${code}\nJSON.stringify(${name})`, {
  ItemType: new Proxy({}, { get: (_, key) => key === 'TM' ? 'TM' : 'Item' }),
  TooltipPosition: { Bottom: 'Bottom', Top: 'Top', Left: 'Left', Right: 'Right' },
 }, { timeout: 1000 }));
}
const trainers = literal('trainers.ts', 'trainers');
const items = literal('items.ts', 'items');
const groups = literal('portals.ts', 'portalGroups');
const rules = require('../kaizo-map-game/data/progression.json');
const overrides = require('../kaizo-map-game/data/progression-overrides.json');
const crosswalk = require('./local-data/early-trainer-crosswalk.json').trainers;
// Persisted IDs stay stable even when the source marker order changes.
const markerIds = require('../kaizo-map-game/data/map-ids.json');
function idLookup(kind) {
 const ids = new Map(Object.entries(markerIds[kind]).map(([id, marker]) => [`${marker.x},${marker.y}`, id]));
 return marker => {
  const id = ids.get(`${marker.x},${marker.y}`);
  if (!id) throw new Error(`Missing ${kind} ID at ${marker.x},${marker.y}`);
  return id;
 };
}
const trainerId = idLookup('trainers');
const itemId = idLookup('items');
// Atlas view rectangles are presentation only. Branch zones prevent ladders from
// granting access to disconnected rooms on the same dungeon floor.
const zones = {
 route1: { name: 'Route 1', area: 'route1', rect: [960, 3530, 390, 650] },
 viridian: { name: 'Viridian City', area: 'viridian', rect: [760, 2430, 780, 1100] },
 forest: { name: 'Viridian Forest', area: 'forest', rect: [70, 3500, 880, 1140] },
 south: { name: 'Route 2 · south gate', area: 'route2', rect: [930, 2350, 290, 180] },
 pewter: { name: 'Pewter City / Route 2 north', area: 'pewter', rect: [770, 940, 800, 930] },
 gym: { name: 'Pewter Gym', area: 'gym', rect: [660, 1090, 210, 270] },
 route3: { name: 'Route 3 / Mt. Moon approach', area: 'route3', rect: [1540, 780, 1370, 660] },
 moon1: { name: 'Mt. Moon · 1F', area: 'moon', rect: [1700, 80, 790, 650] },
 moonB1a: { name: 'Mt. Moon · B1F · eastern branch', area: 'moon', rect: [2900, 220, 350, 330] },
 moonB1b: { name: 'Mt. Moon · B1F · middle branch', area: 'moon', rect: [2600, 270, 320, 300] },
 moonB1c: { name: 'Mt. Moon · B1F · western branch', area: 'moon', rect: [2480, 220, 350, 330] },
 moonB1exit: { name: 'Mt. Moon · B1F · exit passage', area: 'moon', rect: [2910, 240, 240, 190] },
 moonB2a: { name: 'Mt. Moon · B2F · southeast room', area: 'moon', rect: [3470, 440, 430, 300] },
 moonB2b: { name: 'Mt. Moon · B2F · northeast room', area: 'moon', rect: [3610, 70, 410, 360] },
 moonB2main: { name: 'Mt. Moon · B2F · main chamber', area: 'moon', rect: [3220, 60, 800, 650] },
 route4: { name: 'Route 4 · end of implemented map', area: 'route4', rect: [2940, 780, 1000, 410] },
};
function trainerZone(t) {
 const map = crosswalk[trainerId(t)]?.gameMap;
 if (map === 'MAP_VIRIDIAN_FOREST') return 'forest';
 if (map === 'MAP_PEWTER_CITY_GYM') return 'gym';
 if (map === 'MAP_ROUTE3') return 'route3';
 if (map === 'MAP_MT_MOON_1F') return 'moon1';
 if (map === 'MAP_MT_MOON_B2F') return t.x === 3524 ? 'moonB2a' : t.x === 3797 ? 'moonB2b' : 'moonB2main';
 return null;
}
function itemZone(i) {
 if (itemId(i) === 'I26') return 'moonB2main';
 if ([[1233,2479],[1236,2627],[1052,2962]].some(([x,y]) => i.x === x && i.y === y)) return 'viridian';
 if (i.x < 950 && i.y >= 3500 && i.y < 4650) return 'forest';
 if (i.x === 864 && i.y === 1009) return 'pewter';
 if ([1953,2577].includes(i.x) && i.y > 800 && i.y < 1400) return 'route3';
 if (i.y < 740 && i.x >= 1700 && i.x < 2490) return 'moon1';
 if (i.y < 740 && i.x >= 2490 && i.x < 3220) return i.x === 3076 ? 'moonB1exit' : i.x >= 2870 ? 'moonB1a' : i.x >= 2600 ? 'moonB1b' : 'moonB1c';
 if (i.y < 740 && i.x >= 3220 && i.x < 4020) return i.x === 3714 ? 'moonB2a' : [3614,3795,3860].includes(i.x) ? 'moonB2b' : 'moonB2main';
 return null;
}
const ts = trainers.filter(t => trainerZone(t)).map(t => ({ ...t, id: trainerId(t), zone: trainerZone(t), ...crosswalk[trainerId(t)], policy: overrides.trainers[trainerId(t)] }));
const its = items.filter(i => itemZone(i)).map(i => ({ ...i, id: itemId(i), zone: itemZone(i) }));
// Every interior connection below uses the original portal pair and coordinates.
const links = [];
function portal(groupName, index, from, to) {
 const pair = groups.find(g => g.area === groupName).portals[index];
 links.push({ id: `${groupName}:${index}:a`, from, to, point: pair.portal1, arrival: pair.portal2, source: 'atlas portal' });
 links.push({ id: `${groupName}:${index}:b`, from: to, to: from, point: pair.portal2, arrival: pair.portal1, source: 'atlas portal' });
}
portal('Viridian Forest', 0, 'south', 'forest');
portal('Viridian Forest', 1, 'forest', 'pewter');
portal('Pewter Gym', 0, 'pewter', 'gym');
portal('Mt. Moon', 0, 'route3', 'moon1');
portal('Mt. Moon', 1, 'moon1', 'moonB1a');
portal('Mt. Moon', 2, 'moonB1a', 'moonB2a');
portal('Mt. Moon', 3, 'moon1', 'moonB1b');
portal('Mt. Moon', 4, 'moonB1b', 'moonB2b');
portal('Mt. Moon', 5, 'moon1', 'moonB1c');
portal('Mt. Moon', 6, 'moonB1c', 'moonB2main');
portal('Mt. Moon', 7, 'moonB2main', 'moonB1exit');
portal('Mt. Moon', 8, 'moonB1exit', 'route4');
links.push({ id: 'pewter-route3', from: 'pewter', to: 'route3', source: 'overworld connection' },
 { id: 'route3-pewter', from: 'route3', to: 'pewter', source: 'overworld connection' },
 { id: 'route1-viridian', from: 'route1', to: 'viridian', source: 'overworld connection' },
 { id: 'viridian-route1', from: 'viridian', to: 'route1', source: 'overworld connection' },
 { id: 'viridian-route2', from: 'viridian', to: 'south', source: 'overworld connection' },
 { id: 'route2-viridian', from: 'south', to: 'viridian', source: 'overworld connection' });
const legacyHash = createHash('sha256').update(JSON.stringify({ ts, its, links, zones, rules, overrides: { ...overrides, trainers: Object.fromEntries(Object.entries(overrides.trainers).filter(([id]) => ts.some(t => t.id === id))) } })).digest('hex');
const { badges } = require('./local-kanto.cjs')({ zones, ts, its, links, trainers, items, groups, trainerId, itemId, overrides });
// Add a visible travel marker for every ordinary overworld/stair connection.
// Source atlas portals retain their exact coordinates; generated markers sit
// along the current view edge facing the destination view.
for (const zone of Object.keys(zones)) {
 const ordinary=links.filter(l=>l.from===zone&&!l.point), [x,y,w,h]=zones[zone].rect;
 ordinary.forEach((l,index)=>{
  const [tx,ty,tw,th]=zones[l.to].rect, dx=tx+tw/2-x-w/2, dy=ty+th/2-y-h/2;
  const fraction=(index+1)/(ordinary.length+1);
  l.point=Math.abs(dx/w)>Math.abs(dy/h) ? {x:dx>0?x+w-22:x+22,y:y+h*fraction} : {x:x+w*fraction,y:dy>0?y+h-22:y+22};
 });
}
const healingZones=new Set(['forest','viridian','pewter','route3','pallet','cerulean','vermilion','lavender','celadon','fuchsia','cinnabar','saffron','indigo']);
const wildZones=new Set(['route1','forest','south','pewter','route22']);
for (const t of ts) t.aiProfile=require('./local-ai.cjs').trainerProfile(t);
const hash = createHash('sha256').update(JSON.stringify({ ts, its, links, zones, rules, overrides })).digest('hex');
function state(run) { return run.progress ||= { zone: 'route1', won: [], collected: [], visitedDungeons: [], parties: {}, loot: {}, rivalWon: false, lost: false }; }
function editableBlockers(target, kind) {
 return ts.filter(t => (t.policy?.[kind] || []).includes(target)).map(t => t.id);
}
function check(run) {
 const p = state(run);
 if (run.selected === null) throw new Error('Choose a starter first.');
 if (run.battleId) throw new Error('Finish the current encounter first.');
 if (p.lost) throw new Error('This run has ended.');
 if (!p.rivalWon) throw new Error('Defeat the lab rival first.');
 return p;
}
function missing(run, ids) { return (ids || []).filter(id => !state(run).won.includes(id)); }
function heal(run) {
 const p = check(run);
 if (!healingZones.has(p.zone)) throw new Error('Healing is unavailable in this area.');
 if (run.playerState) run.playerState = { ...run.playerState, fullHeal: true };
 return view(run);
}
function travelBlockers(run, link) {
 const p = state(run), area = zones[p.zone].area;
 const needed = [...editableBlockers(link.id, 'blockedConnections')];
 // Mandatory is an area exit rule. A trainer in the destination area cannot
 // trap the player on entering, and gym status adds no implicit requirements.
 if (area !== zones[link.to].area) for (const t of ts) {
  if (zones[t.zone].area === area && t.policy?.mandatory) needed.push(t.id);
 }
 return missing(run, needed);
}
function view(run) {
 const p = state(run);
 return { ...inventory(run), progress: { zone: p.zone, zoneInfo: zones[p.zone], terrain: require('./local-terrain.cjs').location(run).terrain, won: p.won, collected: p.collected, rivalWon: p.rivalWon, lost: p.lost, badges: badges.filter(id => p.won.includes(id)), champion: p.won.includes('league-champion'), healingAvailable: healingZones.has(p.zone), wildAvailable: wildZones.has(p.zone),
  trainers: ts.filter(t => t.zone === p.zone).map(t => ({ ...t, unavailable: p.won.includes(t.id), blockers: missing(run, [...editableBlockers(t.id, 'blockedTrainers'), ...(t.required || [])]) })),
  items: its.filter(i => i.zone === p.zone && i.type !== 'TM').map(i => ({ ...i, collected: p.collected.includes(i.id), blockers: missing(run, editableBlockers(i.id, 'blockedItems')),
   unavailable: false, note: '' })),
  links: links.filter(l => l.from === p.zone).map(l => ({ ...l, name: zones[l.to].name, blockers: travelBlockers(run,l), unavailable: false })),
  warnings: p.won.includes('league-champion') ? ['Champion defeated! Your run is complete; unlocked areas remain available.'] : [],
 }, contentHash: hash };
}
function travel(run, id) {
 const p = check(run), link = links.find(l => l.id === id && l.from === p.zone);
 if (!link) throw new Error('That connection is not available here.');
 if (travelBlockers(run, link).length) throw new Error('Defeat the blocking trainers first.');
 if (zones[link.to].kind === 'dungeon' && zones[p.zone].area !== zones[link.to].area) {
  const key = zones[link.to].area;
  if (!p.visitedDungeons.includes(key)) p.visitedDungeons.push(key);
 }
 p.visitedZones ||= [p.zone];
 if (!p.visitedZones.includes(link.to)) p.visitedZones.push(link.to);
 p.zone = link.to;
 return view(run);
}
function collect(run, id) {
 const p = check(run), item = its.find(i => i.id === id && i.zone === p.zone);
 if (!item || p.collected.includes(id)) throw new Error('That item is unavailable.');
 if (missing(run, editableBlockers(id,'blockedItems')).length) throw new Error('Defeat the item’s blocking trainers first.');
 if (item.type === 'TM') throw new Error('This marker is disabled; see its map note.');
 if (/^tm\d+$/i.test((p.loot[id] || '').replace(/[^a-z0-9]/gi,''))) delete p.loot[id];
 const name = p.loot[id] ||= randomItem(run.world), key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
 run.bag[key] = (run.bag[key] || 0) + 1; p.collected.push(id);
 return { ...view(run), collectedItem: name };
}
// Stable roster slots: starter first internally, other members added as the party grows.
// Exact species persist; level-30 forced evolution must not reroll returning members.
const rivalIds=['T6','T29','T79','T133','T268','T7','league-champion'];
const aceSlot=levels=>levels.lastIndexOf(Math.max(...levels));
function rivalParty(run,t) {
 const p=state(run), lab=run.rivals?.[(run.selected+1)%3];
 if(!run.rivalRoster) {
  run.rivalRoster=[structuredClone(lab || makeSet(run.world,run.world.starters[(run.selected+1)%3].species,8,{trainer:true}))];
  // Migrate old saves using the earliest saved rival party for each returning slot.
  for(const id of rivalIds) {
   const old=p.parties[id], trainer=ts.find(t=>t.id===id);
   if(!old) continue;
   const others=old.filter((_,i)=>i!==aceSlot(trainer.effectiveLevels));
   for(let i=run.rivalRoster.length-1;i<others.length;i++) run.rivalRoster.push(structuredClone(others[i]));
  }
 }
 const levels=t.effectiveLevels, ace=aceSlot(levels), roster=run.rivalRoster;
 while(roster.length<levels.length) {
  const slot=levels.map((_,i)=>i).filter(i=>i!==ace)[roster.length-1];
  roster.push(randomTrainer(run.world,levels[slot],{effectiveLevel:true}));
 }
 let other=1;
 return levels.map((level,i)=>{
  const member=structuredClone(roster[i===ace?0:other++]);
  member.level=level;member.moves=movesAtLevel(run.world,member.species,level);
  return member;
 });
}

function encounter(run, id) {
 const p = check(run), t = ts.find(t => t.id === id && t.zone === p.zone);
 if (!t || p.won.includes(id)) throw new Error('That trainer is unavailable. Rematches are forbidden.');
 if (missing(run, [...editableBlockers(id,'blockedTrainers'), ...(t.required || [])]).length) throw new Error('Defeat the blocking trainers first.');
 if (!allowedHeldItem(run.starters[run.selected].item)) equip(run, '');
 // Atlas levels are already boosted and boss parties already expanded.
 if(rivalIds.includes(id)) p.parties[id]=rivalParty(run,t);
 else p.parties[id] ||= t.effectiveLevels.map(level => randomTrainer(run.world, level, { effectiveLevel: true }));
 return { team: p.parties[id], name: t.name, trainerId: id, aiProfile:t.aiProfile };
}
function wildEncounter(run) {
 const p = check(run);
 if (!wildZones.has(p.zone)) throw new Error('Wild encounters are unavailable in this area.');
 // Cycle through the three saved species; levels remain a random choice of 5 or 8.
 const slots = ['Pidgey','Rattata','Caterpie'];
 // The north Route 2 grass shares the route's pool with its south section.
 const area = p.zone === 'pewter' ? 'south' : p.zone;
 for (const species of slots) if (!run.world.wildAreas[area]?.[species.toLowerCase()]) randomWild(run.world,area,species,3);
 const cycles = p.wildCycles ||= {};
 const index = cycles[area] || 0;
 const species = slots[index], level = run.world.rng.pick([5,8]);
 const template = randomWild(run.world,area,species,3);
 const mon = makeSet(run.world,template.species,level,{item:template.item});
 cycles[area] = (index+1)%slots.length;
 return {team:[mon],name:'Wild Pokémon',wild:true};
}
function finish(run, battle, id) {
 const p = state(run), mon = battle.p1.pokemon[0];
 run.starters[run.selected] = structuredClone(mon.set);
 run.starters[run.selected].item = itemName(mon.item);
 run.playerState = { hp: mon.hp, status: mon.status, statusState: { time: mon.statusState.time, startTime: mon.statusState.startTime },
  experience: mon.experience, pp: Object.fromEntries(mon.baseMoveSlots.map(m => [m.id, m.pp])) };
 if (battle.wild && battle.escapeOutcome) {
  if (battle.escapeOutcome === 'catch') {
   run.starters[run.selected] = structuredClone(battle.p2.pokemon[0].set);
   delete run.playerState;
  }
 } else if (battle.winner === 'Player') { if (id) { if (!p.won.includes(id)) { p.won.push(id); require('./local-tms.cjs').reward(run,id); } } else p.rivalWon = true; }
 else p.lost = true;
 if (!p.lost && !battle.escapeOutcome && battle.levelGains?.has(mon)) evolve(run, mon);
 delete run.battleId;
}
function evolve(run, mon) {
 const native = require('./local-data/firered-evolutions.json')[mon.baseSpecies.id] || [];
 const stats = mon.baseStoredStats;
 const index = native.findIndex(e => {
  if (!e.method.startsWith('EVO_LEVEL') || mon.level < e.parameter) return false;
  switch (e.method) {
   case 'EVO_LEVEL_ATK_GT_DEF': return stats.atk > stats.def;
   case 'EVO_LEVEL_ATK_EQ_DEF': return stats.atk === stats.def;
   case 'EVO_LEVEL_ATK_LT_DEF': return stats.atk < stats.def;
   case 'EVO_LEVEL_SILCOON': return (mon.set.evolutionPersonality ??= run.world.rng.int(10)) < 5;
   case 'EVO_LEVEL_CASCOON': return (mon.set.evolutionPersonality ??= run.world.rng.int(10)) >= 5;
   case 'EVO_LEVEL_SHEDINJA': return false; // No second party member.
   default: return true;
  }
 });
 if (index < 0) return;
 const {Dex} = require('./dist/sim');
 const branches = Dex.mod('gen3local').species.get(mon.baseSpecies.id).evos;
 const branchIndex = branches.findIndex(name => Dex.species.get(name).id === native[index].target);
 const target = run.world.species[mon.baseSpecies.id].evolutions[branchIndex]?.target;
 if (!target) return;
 const replacement = makeSet(run.world,target,mon.level,{item:run.starters[run.selected].item});
 run.starters[run.selected] = replacement;
 // Preserve experience and damage/status across evolution; all new moves start with full PP.
 run.playerState = {...run.playerState, evolutionDamage:mon.maxhp-mon.hp, pp:{}};
 run.evolutionNotice = `${mon.species.name} evolved into ${replacement.species}!`;
}
// Validate editable references early; a typo must never silently remove a lock.
for (const [id, policy] of Object.entries(overrides.trainers)) {
 if (!ts.some(t => t.id === id)) throw new Error(`Unknown override trainer: ${id}`);
 if (typeof policy.mandatory !== 'boolean') throw new Error(`Invalid policy: ${id}`);
 for (const target of policy.blockedItems || []) if (!its.some(i => i.id === target)) throw new Error(`Unknown item blocker target: ${target}`);
 for (const target of policy.blockedTrainers || []) if (!ts.some(t => t.id === target)) throw new Error(`Unknown trainer blocker target: ${target}`);
 for (const target of policy.blockedConnections || []) if (!links.some(l => l.id === target)) throw new Error(`Unknown connection blocker target: ${target}`);
}
module.exports = { view, state, travel, collect, encounter, wildEncounter, heal, finish, hash, legacyHash, trainers: ts, items: its, links, zones, rules };
