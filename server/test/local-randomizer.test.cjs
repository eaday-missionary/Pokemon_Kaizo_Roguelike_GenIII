'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Dex } = require('../dist/sim');
const { createWorld, makeSet, movesAtLevel, worldDex, randomTrainer, randomWild, randomItem, settings, pools, Random } = require('../local-randomizer.cjs');
const { createServer, createKaizoBattle, snapshot, advanceBot } = require('../local-battle.cjs');
const { experience } = require('../local-growth.cjs');
const dex = Dex.mod('gen3local');

test('preset is UPR 4.6.0 settings version 321, not a world seed; Java RNG matches known output', () => {
 assert.equal(settings.version, 321);
 assert.equal(settings.rom, 'Fire Red (U) 1.1');
 assert.equal(settings.startingMoves, 4);
 assert.equal(settings.trainerLevelModifier, 50);
 assert.equal(settings.fullyEvolvedLevel, 30);
 assert.equal(settings.bossExtraPokemon, 3);
 assert.equal(settings.rivalCarriesStarter, true);
 assert.equal(new Random(0).double(), 0.730967787376657);
});

test('all 386 species get consistent randomized stats, abilities and complete FireRed move schedules', () => {
 const world = createWorld(123), same = createWorld(123), different = createWorld(124);
 assert.deepEqual(world, same);
 assert.notDeepEqual(world.species, different.species);
 assert.equal(Object.keys(world.species).length, 386);
 assert.equal(new Set(world.starters.map(s => s.species)).size, 3);
 for (const s of Object.values(world.species)) {
  const original = dex.species.get(s.id);
  assert.deepEqual(s.types, original.types);
  assert.ok(Object.values(s.baseStats).every(n => Number.isInteger(n) && n >= 1 && n <= 255));
  // UPR rounds each weighted stat independently, so its BST may drift slightly.
  assert.ok(Math.abs(Object.values(s.baseStats).reduce((a,b) => a+b,0) - original.bst) <= 6);
  assert.equal(s.learnset.filter(m => m.level === 1).length >= 4, true);
  assert.equal(new Set(s.learnset.map(m => m.move)).size, s.learnset.length);
  assert.ok(s.learnset.every(m => dex.moves.get(m.move).exists && !['struggle','cut','fly','surf','strength','flash','rocksmash','waterfall','dive'].includes(m.move)));
  assert.ok(movesAtLevel(world, s.name, 1).some(id => { const m = dex.moves.get(id); return m.basePower * (Array.isArray(m.multihit) ? 3 : m.multihit || 1) >= 50; }));
  assert.ok(s.abilities.every(a => !['Shadow Tag','Arena Trap','Magnet Pull'].includes(a)));
  assert.equal(s.abilities.includes('Wonder Guard'), s.id === 'shedinja');
  assert.equal(s.growth, [144,145,146,150,151,243,244,245,249,250,251,377,378,379,380,381,382,383,384,385,386].includes(s.num) ? 'SLOW' : 'FLUCTUATING');
 }
 assert.equal(world.species.shedinja.baseStats.hp, 1);
 assert.equal(new Set(world.tms).size, 50);
 assert.ok(pools.starter.every(i => !/^tm\d/.test(i.id) && !/unknown|mail|^(red|blue|pink|green|yellow)scarf$/.test(i.id)));
 assert.ok(pools.allowed.every(i => i.id !== 'luckyegg'));
 const wild1 = randomWild(world, 'route1', 'Pidgey', 3), wild2 = randomWild(world, 'route1', 'Pidgey', 4);
 assert.equal(wild1.species, wild2.species);
 assert.equal(wild1.level, 5);
 const item = randomItem(world);
 assert.ok(pools.good.some(i => i.name === item));
 assert.equal(randomTrainer(world, 5).level, 8);
 assert.equal(world.species[dex.species.get(randomTrainer(world, 30).species).id].evolutions.length, 0);
});

test('randomized species are isolated per battle and real stat calculations use the world data', () => {
 const a = createWorld(9), b = createWorld(10), before = { ...dex.species.get('Bulbasaur').baseStats };
 assert.notDeepEqual(worldDex(a).species.get('Bulbasaur').baseStats, worldDex(b).species.get('Bulbasaur').baseStats);
 const starters = a.starters.map(s => makeSet(a, s.species, 5, { item: s.item }));
 const rivals = a.starters.map(s => makeSet(a, s.species, 8, { trainer: true }));
 const battle = createKaizoBattle({ world: a, starters, rivals, selected: 0 });
 try {
  const player = battle.p1.active[0], base = a.species[player.species.id].baseStats;
  assert.deepEqual(player.baseSpecies.baseStats, base);
  assert.equal(player.maxhp, player.species.id === 'shedinja' ? 1 : Math.floor((2 * base.hp + player.set.ivs.hp) * 5 / 100) + 15);
  assert.equal(player.experience, experience(a.species[player.species.id].growth, 5));
  assert.equal(battle.p2.active[0].species.name, a.starters[1].species);
  const heldId = a.starters[0].item.toLowerCase().replace(/[^a-z0-9]/g, '');
  assert.equal(snapshot(battle).bag.find(i => i.id === heldId)?.count || 0, require('../local-run.cjs').allowedHeldItem(a.starters[0].item) ? 0 : 1);
  for (const side of battle.sides) for (const p of side.pokemon) {
   for (const slot of p.baseMoveSlots) assert.equal(slot.maxpp, battle.dex.moves.get(slot.id).pp);
  }
  assert.deepEqual(worldDex(a).species.get('Castform-Sunny').baseStats, a.species.castform.baseStats);
  for (let turn = 0; turn < 1000 && !battle.ended; turn++) {
   const moves = battle.p1.activeRequest.active[0].moves;
   const index = moves.findIndex(m => !m.disabled && (m.pp > 0 || m.pp === undefined));
   assert.equal(battle.choose('p1', `move ${index + 1}`), true);
   advanceBot(battle);
  }
  assert.equal(battle.ended, true);
 } finally { battle.destroy(); }
 assert.deepEqual(dex.species.get('Bulbasaur').baseStats, before);
});

test('HTTP run flow locks starter selection, prevents repeat encounters, and resets the world', async () => {
 const server = createServer({ saveFile: false });
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const origin = `http://127.0.0.1:${server.address().port}`;
 const post = (route, body) => fetch(`${origin}/api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
 try {
  const run = await (await post('run', {})).json();
  assert.equal(run.starters.length, 3);
  assert.ok(run.starters.every(s => s.level === 5 && s.moves.length === 4 && s.item));
  assert.equal((await post('encounter', { id: run.id })).status, 400);
  assert.equal((await post('starter', { id: run.id, index: 3 })).status, 400);
  assert.equal((await post('starter', { id: run.id, index: 2 })).status, 200);
  assert.equal((await post('starter', { id: run.id, index: 1 })).status, 400);
  const response = await post('encounter', { id: run.id });
  assert.equal(response.status, 200);
  const battle = await response.json();
  assert.equal(battle.player[0].name, run.starters[2].species);
  assert.equal(battle.opponent[0].name, run.starters[0].species);
  assert.equal(battle.opponent[0].level, 8);
  assert.deepEqual(battle.player[0].baseStats, run.starters[2].baseStats);
  assert.equal((await post('encounter', { id: run.id })).status, 400);
  assert.equal((await post('choice', { id: battle.id, choice: 'bag', item: 'maxpotion', target: 0 })).status, 400);
  const next = await (await post('run', { previous: run.id })).json();
  assert.notEqual(next.seed, run.seed);
  assert.equal((await post('starter', { id: run.id, index: 0 })).status, 400);
  assert.equal((await post('choice', { id: battle.id, choice: 'move 1' })).status, 400);
 } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
