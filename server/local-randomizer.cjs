'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
// Algorithms adapted from Universal Pokemon Randomizer ZX v4.6.0 (UPR-ZX team,
// Ajarmar and Dabomstew). See local-data/randomizer-LICENSE.txt and README-KAIZO.md.
const { randomBytes } = require('node:crypto');
const { Dex } = require('./dist/sim');
const source = require('./local-data/firered-randomizer.json');
const PRESET = '321WRIEEjIBAAQABwCRAAKeBhsECQEAFAACCQAuEgAAAAAABRi45ATkAYYICTIGBAIyAAUYEEZpcmUgUmVkIChVKSAxLjF0u1o648M4ig==';
const dex = Dex.mod('gen3local');
const keys = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const legendary = new Set([144,145,146,150,151,243,244,245,249,250,251,377,378,379,380,381,382,383,384,385,386]);
const allSpecies = dex.species.all().filter(s => s.num > 0 && s.num <= 386 && !s.forme);

function decodePreset(value = PRESET) {
 if (value !== PRESET) throw new Error('This prototype supports the supplied FireRed preset only.');
 const bytes = Buffer.from(value.slice(3), 'base64');
 let crc = 0xffffffff;
 for (const byte of bytes.subarray(0, -8)) {
  crc ^= byte;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
 }
 if (((crc ^ 0xffffffff) >>> 0) !== bytes.readUInt32BE(bytes.length - 8)) throw new Error('Invalid settings checksum.');
 return Object.freeze({ version: Number(value.slice(0, 3)), rom: bytes.toString('ascii', 52, 52 + bytes[51]),
  stats: 'random-within-bst', types: 'unchanged', abilities: 'random', banTrappingAbilities: !!(bytes[3] & 16),
  starters: 'random', starterItems: !!(bytes[4] & 16), banBadItems: !!(bytes[4] & 32),
  startingMoves: ((bytes[11] >>> 6) & 3) + 2, learnsets: 'random', moveAttributes: 'unchanged',
  trainerLevelModifier: (bytes[36] & 127) - 50, wildLevelModifier: (bytes[38] & 127) - 50,
  fullyEvolvedLevel: bytes[14] & 127, rivalCarriesStarter: !!(bytes[27] & 2),
  bossExtraPokemon: (bytes[40] >>> 1) & 7, trainerHeldItems: !!(bytes[48] & 7),
  evolutions: 'random-similar-strength-same-type', wildPokemon: 'random-area-mapping',
  evolutionSimilarStrength: !!(bytes[26] & 4), evolutionSameTyping: !!(bytes[26] & 8),
  evolutionStageLimit: bytes[26] & 16 ? 3 : 10, evolutionForceChange: !!(bytes[26] & 32),
  fieldItems: 'random', tms: 'random', tutors: 'unchanged', shops: 'unchanged',
  standardGrowth: 'fluctuating', legendaryGrowth: 'slow',
  miscTweaks: bytes.readUInt32BE(32), banLuckyEgg: !!(bytes.readUInt32BE(32) & (1 << 12)), randomPcItem: !!(bytes.readUInt32BE(32) & (1 << 5)),
 });
}
const settings = decodePreset();

// java.util.Random's 48-bit generator, also used by UPR-ZX. World generation
// is reproducible here; it does not share the battle simulator's RNG.
class Random {
 constructor(seed) { this.state = (BigInt(seed) ^ 0x5deece66dn) & ((1n << 48n) - 1n); }
 bits(n) { this.state = (this.state * 0x5deece66dn + 11n) & ((1n << 48n) - 1n); return Number(this.state >> BigInt(48 - n)); }
 double() { return (this.bits(26) * 134217728 + this.bits(27)) / 9007199254740992; }
 int(n) {
  if ((n & -n) === n) return Math.floor(n * this.bits(31) / 2147483648);
  let bits, value;
  do { bits = this.bits(31); value = bits % n; } while (bits - value + n - 1 >= 2147483648);
  return value;
 }
 pick(list) { if (!list.length) throw new Error('Empty randomizer pool'); return list[this.int(list.length)]; }
 shuffle(list) { const result = [...list]; for (let i = result.length; i > 1; i--) { const j = this.int(i); [result[i - 1], result[j]] = [result[j], result[i - 1]]; } return result; }
}

function randomStats(species, rng) {
 const shedinja = species.id === 'shedinja', rolledKeys = shedinja ? keys.slice(1) : keys;
 const budget = species.bst - (shedinja ? 51 : 70);
 for (;;) {
  const weights = rolledKeys.map(() => rng.double()), total = weights.reduce((a, b) => a + b, 0);
  const values = Object.fromEntries(rolledKeys.map((key, i) => [key, Math.max(1, Math.round(weights[i] / total * budget)) + (key === 'hp' ? 20 : 10)]));
  if (shedinja) values.hp = 1;
  if (Object.values(values).every(v => v <= 255)) return values;
 }
}

function itemPools() {
 const banned = new Set([0, 72, 82, 105, 267]);
 for (const [start, count] of [[259,30],[349,28],[52,11],[87,6],[99,4],[112,9],[176,3],[226,28],[347,2],[339,8]]) {
  for (let n = start; n < start + count; n++) banned.add(n);
 }
 const allowed = source.items.filter(i => !banned.has(i.num) && !(settings.banLuckyEgg && i.id === 'luckyegg'));
 const bad = new Set(['lightball','oranberry','souldew']);
 for (const [start, count] of [['orangemail',12],['figyberry',33],['luckypunch',4],['redscarf',5],['shoalsalt',6]]) {
  const num = source.items.find(i => i.id === start).num;
  for (const item of source.items) if (item.num >= num && item.num < num + count) bad.add(item.id);
 }
 return { allowed, good: allowed.filter(i => !bad.has(i.id)), starter: allowed.filter(i => !bad.has(i.id) && !/^tm\d+$/.test(i.id)) };
}
const pools = itemPools();
const hm = new Set(['cut','fly','surf','strength','flash','rocksmash','waterfall','dive']);
const moves = [...new Map(dex.moves.all().filter(m => m.num > 0 && m.num <= 354).map(m => [m.num, dex.moves.get(m.id)])).values()]
 .filter(m => m.id !== 'struggle' && !hm.has(m.id));
const notGuaranteed = new Set(['selfdestruct','dreameater','explosion','snore','falseswipe','futuresight','fakeout','focuspunch','doomdesire','constrict','rage','rollout','iceball','spitup','sonicboom','dragonrage','horndrill','guillotine','fissure','sheercold']);
const damaging = moves.filter(m => {
 const hits = Array.isArray(m.multihit) ? 3 : m.multihit || 1, power = m.basePower * hits;
 return !notGuaranteed.has(m.id) && (power >= 100 || (power >= 50 && (m.accuracy === true || m.accuracy >= 90)));
});

function randomLearnset(species, stats, rng) {
 const levels = [...source.levels[species.id]];
 while (levels.filter(n => n === 1).length < settings.startingMoves) levels.unshift(1);
 const attackSlot = levels.lastIndexOf(1), learnt = [];
 for (let i = 0; i < levels.length; i++) {
  let pool = moves;
  if (i === attackSlot) {
   const category = rng.double() < stats.atk / (stats.atk + stats.spa) ? 'Physical' : 'Special';
   pool = damaging.filter(m => m.category === category);
  }
  learnt.push(rng.pick(pool.filter(m => !learnt.includes(m.id))).id);
 }
 const guaranteed = learnt[attackSlot], shuffled = rng.shuffle(learnt), index = shuffled.indexOf(guaranteed);
 [shuffled[index], shuffled[attackSlot]] = [shuffled[attackSlot], shuffled[index]];
 return levels.map((level, i) => ({ level, move: shuffled[i] }));
}

function createWorld(seed = randomBytes(6).readUIntBE(0, 6)) {
 if (!Number.isSafeInteger(seed) || seed < 0 || seed >= 2 ** 48) throw new Error('Invalid world seed.');
 const rng = new Random(seed), species = {};
 // Duplicated abilities are weighted together, then a variant is selected.
 const variants = { insomnia: ['Insomnia','Vital Spirit'], clearbody: ['Clear Body','White Smoke'], hugepower: ['Huge Power','Pure Power'], battlearmor: ['Battle Armor','Shell Armor'], cloudnine: ['Cloud Nine','Air Lock'] };
 const duplicate = new Set(['vitalspirit','whitesmoke','purepower','shellarmor','airlock']);
 const abilityPool = dex.abilities.all().filter(a => a.num > 0 && a.num <= 76 && !duplicate.has(a.id) && !['wonderguard','shadowtag','arenatrap','magnetpull'].includes(a.id));
 const ability = except => {
  const entry = rng.pick(abilityPool.filter(a => (variants[a.id] || [a.name]).some(name => name !== except)));
  return rng.pick((variants[entry.id] || [entry.name]).filter(name => name !== except));
 };
 for (const original of allSpecies) {
  const baseStats = randomStats(original, rng);
  const abilities = original.id === 'shedinja' ? ['Wonder Guard'] : [ability()];
  if (original.id !== 'shedinja' && rng.double() < .5) abilities.push(ability(abilities[0]));
  const decision = rng.double();
  const wildItems = decision < .5 ? { common: '', rare: '' } : decision < .65 ? { common: '', rare: rng.pick(pools.good).name } : decision < .8 ? { common: rng.pick(pools.good).name, rare: '' } : { common: rng.pick(pools.good).name, rare: rng.pick(pools.good).name };
  if (wildItems.common && wildItems.common === wildItems.rare) wildItems.rare = rng.pick(pools.good.filter(i => i.name !== wildItems.common)).name;
  species[original.id] = { id: original.id, name: original.name, num: original.num, types: [...original.types], originalBST: original.bst,
   baseStats, abilities, learnset: randomLearnset(original, baseStats, rng), wildItems,
   growth: legendary.has(original.num) ? 'SLOW' : 'FLUCTUATING', evolutions: [] };
 }
 // UPR-ZX AbstractRomHandler.randomizeEvolutions / pickEvoPowerLvlReplacement.
 // Limits concern the NEW graph, never a candidate's original evolutionary stage.
 const picked = new Set();
 const power = s => s.id === 'shedinja' ? Math.floor(keys.slice(1).reduce((n,k) => n+species[s.id].baseStats[k],0)*6/5) : keys.reduce((n,k) => n+species[s.id].baseStats[k],0);
 const reaches = (start, target, visited = new Set()) => {
  if (start === target) return true;
  if (visited.has(start)) return false;
  visited.add(start);
  return species[start].evolutions.some(e => reaches(e.target, target, visited));
 };
 for (const original of rng.shuffle(allSpecies)) {
  for (const oldName of original.evos) {
   const old = dex.species.get(oldName), from = species[original.id];
   const parents = Object.fromEntries(allSpecies.map(s => [s.id,[]])), up = new Map(), down = new Map();
   for (const s of Object.values(species)) for (const e of s.evolutions) parents[e.target].push(s.id);
   const prefix = id => { if (!up.has(id)) up.set(id,1+Math.max(0,...parents[id].map(prefix))); return up.get(id); };
   const suffix = id => {
    if (!down.has(id)) {
     const edges = species[id].evolutions;
     // Reserve a stage for an evolving species whose edges are not assigned yet.
     down.set(id,edges.length ? 1+Math.max(...edges.map(e=>suffix(e.target))) : dex.species.get(id).evos.length ? 2 : 1);
    }
    return down.get(id);
   };
   let candidates = allSpecies.filter(s => s.id !== from.id && (!settings.evolutionForceChange || !original.evos.includes(s.name)) && species[s.id].growth === from.growth && !from.evolutions.some(e => e.target === s.id) && !reaches(s.id, from.id) && prefix(from.id)+suffix(s.id) <= settings.evolutionStageLimit);
   if (!candidates.length) throw new Error('No valid randomized evolution target.');
   const types = original.id === 'eevee' ? [old.types[0]] : original.types;
   const typed = candidates.filter(s => s.types.some(t => types.includes(t)));
   if (settings.evolutionSameTyping && typed.length) candidates = typed;
   let close = candidates;
   if (settings.evolutionSimilarStrength && candidates.length > 1) {
    const bst = power(old), emergency = [];
    let low = bst-Math.floor(bst/10), high = bst+Math.floor(bst/10), rounds = 0;
    close = [];
    while (!close.length || (close.length < 3 && rounds < 3)) {
     for (const s of candidates) if (power(s) >= low && power(s) <= high && !close.includes(s) && !emergency.includes(s)) (picked.has(s.id) ? emergency : close).push(s);
     if (rounds >= 2 && !close.length) close.push(...emergency);
     low -= Math.floor(bst/20); high += Math.floor(bst/20); rounds++;
    }
   }
   const target = close.length === 1 ? close[0] : rng.pick(close);
   picked.add(target.id);
   from.evolutions.push({ target: target.id, level: old.evoLevel, type: old.evoType, item: old.evoItem, condition: old.evoCondition });
  }
 }
 const starters = rng.shuffle(allSpecies).slice(0, 3).map(s => ({ species: s.name, item: rng.pick(pools.starter).name }));
 const tms = rng.shuffle(moves).slice(0, 50).map(m => m.id);
 const world = { seed, settings, species, starters, tms, pcItem: rng.pick(pools.starter).name, wildAreas: {} };
 // Keep RNG state private to this world; future encounters can reuse the same data.
 Object.defineProperty(world, 'rng', { value: rng });
 return world;
}

function movesAtLevel(world, name, level) {
 const s = world.species[dex.species.get(name).id];
 return s.learnset.filter(m => m.level <= level).slice(-4).map(m => m.move);
}
function makeSet(world, name, level, options = {}) {
 const s = world.species[dex.species.get(name).id], rng = world.rng;
 const ivs = Object.fromEntries(keys.map(k => [k, rng.int(32)]));
 const original = dex.species.get(s.name);
 const gender = original.gender || (rng.double() < original.genderRatio.F ? 'F' : 'M');
 return { species: s.name, level, ability: rng.pick(s.abilities), item: options.item || '',
  gender,
  nature: rng.pick(dex.natures.all()).name,
  ivs, evs: Object.fromEntries(keys.map(k => [k, 0])), moves: movesAtLevel(world, s.name, level) };
}
function randomItem(world) { return world.rng.pick(pools.good.filter(i => !/^tm\d+$/i.test(i.id))).name; }
function trainerSpecies(world, name, level) {
 let s = dex.species.get(name);
 const visited = new Set();
 while (level >= settings.fullyEvolvedLevel && world.species[s.id].evolutions.length && !visited.has(s.id)) {
  visited.add(s.id); s = dex.species.get(world.rng.pick(world.species[s.id].evolutions).target);
 }
 return s.name;
}
function randomTrainer(world, baseLevel, options = {}) {
 const level = Math.min(100, Math.max(1, options.effectiveLevel ? baseLevel : Math.round(baseLevel * 1.5)));
 let s = world.rng.pick(allSpecies.filter(s => level >= 20 || !world.species[s.id].abilities.includes('Wonder Guard')));
 return makeSet(world, trainerSpecies(world,s.name,level), level, { trainer: true });
}
function randomWild(world, area, originalSpecies, baseLevel) {
 const mapping = world.wildAreas[area] ||= {}, original = dex.species.get(originalSpecies).id;
 if (!mapping[original]) mapping[original] = world.rng.pick(allSpecies.filter(s => !Object.values(mapping).includes(s.id))).id;
 const name = mapping[original], held = world.species[name].wildItems, roll = world.rng.int(100);
 return makeSet(world, name, Math.min(100, Math.max(1, Math.round(baseLevel * 1.5))), { item: roll < 50 ? held.common : roll < 55 ? held.rare : '' });
}
function worldDex(world) {
 const local = Object.create(dex), cache = new Map();
 local.species = Object.create(dex.species);
 local.species.get = name => {
  if (name && typeof name !== 'string') return name;
  const original = dex.species.get(name), data = world.species[original.id] || world.species[dex.species.get(original.baseSpecies).id];
  if (!data) return original;
  if (!cache.has(original.id)) cache.set(original.id, Object.assign(Object.create(Object.getPrototypeOf(original)), original, {
   baseStats: { ...data.baseStats }, bst: Object.values(data.baseStats).reduce((a,b) => a+b,0),
   abilities: Object.fromEntries(data.abilities.map((a,i) => [i, a])),
   evos: data.evolutions.map(e => world.species[e.target].name),
  }));
  return cache.get(original.id);
 };
 local.species.getByID = id => local.species.get(id);
 return local;
}
module.exports = { PRESET, settings, decodePreset, Random, createWorld, makeSet, movesAtLevel, worldDex, randomTrainer, trainerSpecies, randomWild, randomItem, pools };
