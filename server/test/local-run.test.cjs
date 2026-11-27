'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorld, makeSet } = require('../local-randomizer.cjs');
const { createKaizoBattle, snapshot, advanceBot, createServer } = require('../local-battle.cjs');
const { chooseBag } = require('../local-bag.cjs');
const { inventory, pickup, equip } = require('../local-run.cjs');

function fixture() {
 const world = createWorld(42);
 for (const name of ['chansey', 'bulbasaur']) world.species[name].baseStats = { hp: 200, atk: 50, def: 100, spa: 50, spd: 100, spe: 100 };
 const player = { ...makeSet(world, 'Chansey', 50), ability: 'Run Away', nature: 'Adamant', item: 'Smoke Ball', moves: ['Water Gun', 'Growl', 'Splash', 'Tail Whip'] };
 const rival = { ...makeSet(world, 'Bulbasaur', 29, {trainer:true}), ability: 'Color Change', moves: ['Tackle', 'Growl', 'Splash', 'Tail Whip'] };
 return { world, starters: [player], rivals: [rival, rival, rival], selected: 0, bag: {}, knowledge: {}, pickedUp: false };
}

test('pickup is optional and one-time; held items swap without duplication; healing count includes only HP items', () => {
 const run = fixture(); run.world.pcItem = 'Potion'; run.bag.smokeball = 1; run.starters[0].item = '';
 assert.equal(inventory(run).healingCount, 0);
 assert.equal(pickup(run).healingCount, 1);
 assert.throws(() => pickup(run), /already/);
 assert.equal(equip(run, 'smokeball').heldItem, 'Smoke Ball');
 assert.equal(inventory(run).healingCount, 1);
 assert.equal(run.bag.smokeball, 0);
 assert.throws(() => equip(run, 'potion'), /Only consumable/);
 equip(run, '');
 assert.equal(inventory(run).healingCount, 1);
 equip(run, '');
 assert.equal(run.bag.smokeball, 1);
 run.bag.ether = 2; run.bag.fullheal = 3; run.bag.blueflute = 1;
 assert.equal(inventory(run).healingCount, 1);
 run.bag.fullrestore = 2;
 assert.equal(inventory(run).healingCount, 3);
 assert.equal(inventory(run).bag.find(item => item.id === 'ether').healing, true);
 assert.throws(() => equip(run, 'leftovers'), /unavailable/);
 run.battleId = 'active';
 assert.throws(() => equip(run, 'potion'), /between encounters/);
});

test('real Color Change activation and used moves reveal knowledge across battles, with new rival moves hidden', () => {
 const run = fixture(); run.rivals[1].moves = ['Tackle'];
 const battle = createKaizoBattle(run);
 try {
  let view = snapshot(battle);
  assert.equal(view.opponent[0].ability, 'Unknown');
  assert.deepEqual(view.opponent[0].moves.map(m => m.name), Array(4).fill('Unknown'));
  assert.equal(view.player[0].nature, 'Adamant');
  assert.deepEqual(view.player[0].types, ['Normal']);
  assert.equal(view.player[0].gender, 'F');
  assert.deepEqual(view.opponent[0].types, ['Grass', 'Poison']);
  assert.equal(view.opponent[0].gender, run.rivals[1].gender);
  assert.equal(view.player[0].item, 'Smoke Ball');
  assert.equal(battle.choose('p1', 'move 1'), true); advanceBot(battle);
  view = snapshot(battle);
  assert.equal(view.opponent[0].ability, 'Color Change');
  assert.deepEqual(view.opponent[0].types, ['Water']);
  assert.equal(view.opponent[0].moves[0].name, 'Tackle');

  assert.equal(run.knowledge.bulbasaur.moves.length, 1);
  snapshot(battle); assert.equal(run.knowledge.bulbasaur.moves.length, 1);
 } finally { battle.destroy(); }
 const again = createKaizoBattle(run);
 try {
  assert.equal(snapshot(again).opponent[0].ability, 'Color Change');
  assert.equal(snapshot(again).opponent[0].moves[0].name, 'Tackle');
 } finally { again.destroy(); }
 run.knowledge.bulbasaur.moves.push('surf');
 run.rivals[1].moves = ['Surf', 'Tackle', 'Splash', 'Tail Whip'];
 const changed = createKaizoBattle(run);
 try {
  const view = snapshot(changed);
  assert.equal(view.opponent[0].moves[0].name, 'Unknown');
  assert.equal(view.opponent[0].moves[1].name, 'Tackle');
  // Ordinary encounters retain all species knowledge, including moves seen elsewhere.
  changed.rival = false;
  assert.equal(snapshot(changed).opponent[0].moves[0].name, 'Surf');
  changed.p2.active[0].baseAbility = 'runaway';
  assert.equal(snapshot(changed).opponent[0].ability, 'Unknown');
 } finally { changed.destroy(); }
});

test('run bag healing consumes one item and one battle action, while consumed held items leave inventory', () => {
 const run = fixture(); run.bag.potion = 2;
 run.starters[0].item = 'Oran Berry';
 const battle = createKaizoBattle(run);
 try {
  const player = battle.p1.active[0];
  player.hp -= 30;
  chooseBag(battle, 'potion', 0); advanceBot(battle);
  const view = snapshot(battle);
  assert.equal(view.turn, 2);
  assert.equal(view.healingCount, 1);
  assert.equal(run.bag.potion, 1);
  player.hp = Math.floor(player.maxhp / 2);
  assert.equal(battle.choose('p1', 'move 2'), true); advanceBot(battle);
  snapshot(battle);
  assert.equal(run.starters[0].item, '');
  assert.equal(inventory(run).bag.some(i => i.id === 'oranberry'), false);
 } finally { battle.destroy(); }
});

test('HTTP inventory validates pickup and blocks held-item changes during battle', async () => {
 const server = createServer({ saveFile: false });
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const post = (route, body) => fetch(`http://127.0.0.1:${server.address().port}/api/${route}`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) });
 try {
  const run = await (await post('run', {})).json();
  assert.equal((await post('pickup', {id:run.id})).status, 400);
  const bag = await (await post('starter', {id:run.id, index:0})).json();
  assert.equal(bag.pickedUp, true);
  assert.ok(bag.bag.reduce((n, i) => n + i.count, 0) >= 1);
  assert.equal((await post('pickup', {id:run.id})).status, 400);
  const item = bag.bag[0];
  assert.equal((await post('equip', {id:run.id, item:item.id})).status, item.canHold ? 200 : 400);
  if (!item.canHold) await post('equip', {id:run.id, item:''});
  const battle = await (await post('encounter', {id:run.id})).json();
  assert.equal(battle.player[0].item, item.canHold ? item.name : '');
  assert.equal((await post('equip', {id:run.id, item:''})).status, 400);
  assert.equal((await post('pickup', {id:run.id})).status, 400);
 } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});


test('Trace reveals the species original ability without remembering the copied ability', () => {
 const run = fixture(); run.rivals[1].ability = 'Trace';
 const battle = createKaizoBattle(run);
 try {
  assert.equal(battle.p2.active[0].ability, 'runaway');
  assert.equal(snapshot(battle).opponent[0].ability, 'Trace');
  assert.deepEqual(run.knowledge.bulbasaur.abilities, ['trace']);
 } finally { battle.destroy(); }
});


test('genders use the world RNG and species ratios, including fixed genders and genderless species', () => {
 const world = createWorld(77), same = createWorld(77);
 const rolls = Array.from({length:100}, () => makeSet(world, 'Bulbasaur', 5).gender);
 assert.deepEqual(rolls, Array.from({length:100}, () => makeSet(same, 'Bulbasaur', 5).gender));
 assert.ok(rolls.includes('M') && rolls.includes('F'));
 assert.equal(makeSet(world, 'Chansey', 5).gender, 'F');
 assert.equal(makeSet(world, 'Tauros', 5).gender, 'M');
 assert.equal(makeSet(world, 'Magnemite', 5).gender, 'N');
});


test('legal held items survive battle creation; prohibited restored items move to the bag once', () => {
 for (const item of ['Smoke Ball','Oran Berry','Lum Berry','White Herb','Mental Herb']) {
  const run=fixture();run.starters[0].item=item;
  const battle=createKaizoBattle(run);
  try {assert.equal(snapshot(battle).player[0].item,item);} finally {battle.destroy();}
 }
 const run=fixture();run.starters[0].item='Leftovers';
 const battle=createKaizoBattle(run);
 try {assert.equal(snapshot(battle).player[0].item,'');assert.equal(run.bag.leftovers,1);} finally {battle.destroy();}
 const again=createKaizoBattle(run);
 try {assert.equal(run.bag.leftovers,1);} finally {again.destroy();}
});
