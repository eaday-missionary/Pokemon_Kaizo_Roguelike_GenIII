'use strict';
// Gen III entries of the banned-move reference linked by the official rules.
// https://gist.github.com/psydetrack/884443c4c4054decce2804bb513d8d45
const banned = new Set(('cut fly surf strength rocksmash waterfall flash absorb megadrain leechseed recover softboiled dreameater leechlife spore rest gigadrain milkdrink healbell painsplit batonpass morningsun synthesis moonlight swallow wish assist ingrain refresh slackoff aromatherapy').split(' '));
function moveRestriction(battle, p, id) {
 if (!battle.kaizo || p.side !== battle.p1) return '';
 const move = battle.dex.moves.get(id);
 // Mimic changes the live slot, not its corresponding original base slot.
 const slot = p.moveSlots.findIndex(s => s.id === id);
 const copied = slot >= 0 && p.baseMoveSlots[slot]?.id === 'mimic' && id !== 'mimic';
 if (banned.has(id) && !copied) return 'Banned player move under Kaizo rules.';
 const original = battle.randomWorld.species[p.baseSpecies.id];
 if (p.hasAbility(['Huge Power','Pure Power']) && move.category === 'Physical' &&
  original.originalBST > 399 && !(original.originalBST <= 410 && original.evolutions.length)) {
  return `${p.getAbility().name}: physical attacks are restricted for this Pokemon's original BST (${original.originalBST}) under Kaizo rules.`;
 }
 return '';
}
function allowedHeldItem(id) {
 id = (id || '').toLowerCase().replace(/[^a-z0-9]/g,'');
 return !id || require('./dist/sim').Dex.mod('gen3').items.get(id).isBerry || ['berryjuice','whiteherb','mentalherb','smokeball'].includes(id);
}
function installRestrictions(battle, p) {
 // Also suppress items acquired through Trick/Thief or restored from an old save.
 const ignoringItem = p.ignoringItem;
 p.ignoringItem = function() { return !allowedHeldItem(this.item) || ignoringItem.call(this); };
 battle.onEvent('BeforeMove', battle.format, function(pokemon, target, move) {
  const reason = moveRestriction(this,pokemon,move.id);
  if (reason) { this.add('-message',reason); return false; }
 });
}
module.exports = { moveRestriction, allowedHeldItem, installRestrictions, bannedMoves: banned };
