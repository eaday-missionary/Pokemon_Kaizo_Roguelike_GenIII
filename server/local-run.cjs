'use strict';

const { Dex } = require('./dist/sim');
const { ITEMS } = require('./local-bag.cjs');
const { pools } = require('./local-randomizer.cjs');
const { allowedHeldItem } = require('./local-kaizo-rules.cjs');
const dex = Dex.mod('gen3');
const idOf = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');
const itemNames = new Map(pools.allowed.map(item => [item.id, item.name]));
const itemName = id => itemNames.get(id) || ITEMS[id]?.name || id || '';
function healingItem(id) {
 const item = ITEMS[id];
 return !!(item && !item.reusable && (item.hp || item.status || item.pp));
}
// Evolution items have no legal battle use; their item/trade triggers have no UI yet.
function inventory(run) {
 const bag = Object.entries(run.bag || {}).filter(([, count]) => count > 0)
  .map(([id, count]) => ({ id, name: itemName(id), count, outsideUse: ['ppup','ppmax'].includes(id), healing: healingItem(id), canHold: allowedHeldItem(id), tm: require('./local-tms.cjs').tmInfo(run,id) }));
 return { bag, tmLearnset: require('./local-tms.cjs').tmLearnset(run), healingCount: bag.filter(i => ITEMS[i.id]?.hp).reduce((n, i) => n + i.count, 0),
  pickedUp: !!run.pickedUp, heldItem: run.selected === null ? '' : run.starters[run.selected].item };
}
function pickup(run) {
 if (run.selected === null) throw new Error('Choose your starter first.');
 if (run.battleId) throw new Error('Pick up the item before the rival encounter.');
 if (run.pickedUp) throw new Error('You already picked up this item.');
 const id = idOf(run.world.pcItem);
 run.bag[id] = (run.bag[id] || 0) + 1;
 run.pickedUp = true;
 return inventory(run);
}
function equip(run, id) {
 if (run.selected === null) throw new Error('Choose your starter first.');
 if (run.battleId) throw new Error('Held items can only be changed between encounters.');
 if (typeof id !== 'string' || (id && !run.bag[id])) throw new Error('That item is unavailable.');
 if (!allowedHeldItem(id)) throw new Error('Only consumable held items or Smoke Ball are allowed in battle.');
 const starter = run.starters[run.selected], previous = idOf(starter.item || '');
 if (id) run.bag[id]--;
 if (previous) run.bag[previous] = (run.bag[previous] || 0) + 1;
 starter.item = itemName(id);
 return inventory(run);
}

function useOutsideItem(run,id,slot) {
 if (run.selected == null || run.battleId || run.progress?.lost) throw Error('Items can only be used between battles in a live run.');
 if (!['ppup','ppmax'].includes(id) || !run.bag[id]) throw Error('That item is unavailable for use outside battle.');
 const set=run.starters[run.selected];
 if (!Number.isInteger(slot) || slot<0 || slot>=set.moves.length) throw Error('Choose a move.');
 const move=dex.moves.get(set.moves[slot]);
 const previous=set.localPPUps?.[move.id] || 0;
 if (move.noPPBoosts || move.pp<5 || previous>=3) throw Error("It won't have any effect.");
 const next=id==='ppmax'?3:previous+1;
 const max=n=>move.pp+Math.floor(move.pp*n/5);
 if (run.playerState && !run.playerState.fullHeal) {
  const pp=run.playerState.pp ||= {};
  pp[move.id]=Math.min(max(next),(pp[move.id] ?? max(previous))+max(next)-max(previous));
 }
 (set.localPPUps ||= {})[move.id]=next;
 run.bag[id]--;
 return inventory(run);
}

// Knowledge belongs to the randomized world, not a particular battle. Only
// protocol events that publicly expose an ability or move teach the tracker.
function observe(battle) {
 const memory = battle.knowledge ||= {};
 const record = p => memory[p.baseSpecies.id] ||= { abilities: [], moves: [] };
 if (battle.rival) {
  const rosters = battle.run.rivalMoves ||= {};
  for (const p of battle.p2.pokemon) {
   const previous = rosters[p.baseSpecies.id];
   rosters[p.baseSpecies.id] = p.baseMoveSlots.map(m => ({ id: m.id,
    revealed: previous ? !!previous.find(old => old.id === m.id)?.revealed : !!record(p).moves.includes(m.id) }));
  }
 }
 const find = ident => battle.getAllPokemon().find(p => p.getSlot() === ident?.split(':')[0]);
 const reveal = (p, name) => {
  const id = dex.abilities.get(name || '').id;
  if (p?.side === battle.p2 && id === p.baseAbility && !record(p).abilities.includes(id)) record(p).abilities.push(id);
 };
 for (const line of battle.log.slice(battle.observedThrough || 0)) {
  const parts = line.split('|'), event = parts[1], actor = find(parts[2]);
  if (parts.includes('[silent]')) continue;
  if (event === 'move' && actor?.side === battle.p2 && !parts.some(p => p.startsWith('[from]'))) {
   const id = dex.moves.get(parts[3]).id;
   if (actor.baseMoveSlots.some(m => m.id === id) && !record(actor).moves.includes(id)) record(actor).moves.push(id);
   const slot = battle.rival && battle.run.rivalMoves[actor.baseSpecies.id]?.find(m => m.id === id);
   if (slot) slot.revealed = true;
  }
  const source = find(parts.find(p => p.startsWith('[of] '))?.slice(5));
  if (event === '-ability') {
   reveal(actor, parts[3]);
   // Trace and Skill Swap publicly identify the original ability as well as
   // the temporary replacement. Never remember a copied ability for a species.
   reveal(actor, parts[4]);
   if (parts.includes('[from] ability: Trace')) reveal(source, parts[3]);
   continue;
  }
  const ability = parts.find(p => /^(?:\[from\] )?ability: /.test(p))?.replace(/^(?:\[from\] )?ability: /, '');
  if (!ability) continue;
  // [of] identifies the ability owner when it differs from the affected Pokemon.
  reveal(source || actor, ability);
 }
 battle.observedThrough = battle.log.length;
}
function knownOpponent(battle, p) {
 const known = battle.knowledge?.[p.baseSpecies.id];
 const ability = known?.abilities.includes(p.baseAbility) ? battle.dex.abilities.get(p.baseAbility).name : 'Unknown';
 const moves = p.baseMoveSlots.map(m => {
  const revealed = battle.rival ? battle.run.rivalMoves[p.baseSpecies.id]?.find(slot => slot.id === m.id)?.revealed : known?.moves.includes(m.id);
  return revealed ? { id: m.id, name: m.move } : { name: 'Unknown' };
 });
 while (moves.length < 4) moves.push({ name: 'Unknown' });
 return { ability, moves: moves.slice(0, 4) };
}
module.exports = { useOutsideItem, inventory, pickup, equip, healingItem, itemName, observe, knownOpponent, allowedHeldItem };
