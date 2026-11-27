'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createWorld, PRESET } = require('./local-randomizer.cjs');
const progression = require('./local-progression.cjs');
function pack(run) { return { ...run, world: { ...run.world, rngState: String(run.world.rng.state) } }; }
function unpack(value) {
 const run = structuredClone(value), world = createWorld(run.world.seed);
 const { rngState, ...data } = run.world;
 Object.assign(world, data); world.rng.state = BigInt(rngState); run.world = world;
 // Older imports combined Dugtrio's version branches and used LeafGreen Deoxys.
 // Keep existing randomized moves and RNG state; trim only the surplus slots.
 const schedules = require('./local-data/firered-randomizer.json').levels;
 for (const id of ['dugtrio','deoxys']) {
  const counts = {}, seen = {};
  for (const level of schedules[id]) counts[level] = (counts[level] || 0)+1;
  counts[1] = Math.max(counts[1] || 0,4);
  world.species[id].learnset = world.species[id].learnset.filter(m => (seen[m.level] = (seen[m.level] || 0)+1) <= (counts[m.level] || 0));
 }
 // Legacy starter saves may contain a TM held item. Keep the item in the
 // selected player's bag, without rerolling the saved world or consuming RNG.
 const tmId = item => (item || '').toLowerCase().replace(/[^a-z0-9]/g,'');
 for (const starter of world.starters || []) if (/^tm\d+$/.test(tmId(starter.item))) starter.item='';
 for (const [index,starter] of (run.starters || []).entries()) {
  const id=tmId(starter.item);
  if (!/^tm\d+$/.test(id)) continue;
  if (index===run.selected) {run.bag ||= {};run.bag[id]=(run.bag[id] || 0)+1;}
  starter.item='';
 }
 return run;
}
// Atlas IDs are stable across the additive Kanto expansion. Accept an older map
// hash only when every saved progression reference still resolves; never rebuild
// the saved world or its evolution graph to migrate map content.
function compatibleProgress(run) {
 const p=run?.progress;
 if (!p || !progression.zones[p.zone]) return false;
 const trainers=new Set(progression.trainers.map(t=>t.id)),items=new Set(progression.items.map(i=>i.id));
 const dungeons=new Set(Object.values(progression.zones).filter(z=>z.kind==='dungeon').map(z=>z.area));
 dungeons.add('tower-rival');dungeons.add('tower-rescue');
 return Array.isArray(p.won) && p.won.every(id=>trainers.has(id)) &&
  Array.isArray(p.collected) && p.collected.every(id=>items.has(id)) &&
  Object.keys(p.parties || {}).every(id=>trainers.has(id)) &&
  Object.keys(p.loot || {}).every(id=>items.has(id)) &&
  (p.visitedDungeons || []).every(id=>dungeons.has(id)) &&
  (p.visitedZones || []).every(id=>progression.zones[id]);
}
function store(file = path.join(__dirname, 'local-saves/current.json')) {
 return {
  write(run, active) {
   fs.mkdirSync(path.dirname(file), { recursive: true });
   const record = { version: 1, contentHash: progression.hash, preset: PRESET, run: pack(run), active: active || null };
   fs.writeFileSync(`${file}.tmp`, JSON.stringify(record)); fs.renameSync(`${file}.tmp`, file);
  },
  read() {
   if (!fs.existsSync(file)) return null;
   const record = JSON.parse(fs.readFileSync(file, 'utf8'));
   if (record.version !== 1 || (![progression.hash, progression.legacyHash].includes(record.contentHash) && !compatibleProgress(record.run)) || record.preset !== PRESET) throw new Error('Local save uses different progression/settings. Back up server/local-saves/current.json and start a new run.');
   return { run: unpack(record.run), active: record.active };
  },
 };
}
module.exports = { pack, unpack, store };
