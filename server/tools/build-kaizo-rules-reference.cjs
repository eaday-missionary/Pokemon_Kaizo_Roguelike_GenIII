'use strict';
// Downloaded source snapshots are retained with their original attribution.
const fs = require('node:fs');
const path = require('node:path');
const {Dex} = require('../dist/sim');
const root = path.join(__dirname,'../..');
const source = fs.readFileSync(path.join(__dirname,'../local-data/ironmon-rules-source.md'),'utf8');
const moves = fs.readFileSync(path.join(__dirname,'../local-data/ironmon-banned-moves-source.md'),'utf8');
const dex = Dex.mod('gen3local');
const species = dex.species.all().filter(s=>s.num>0 && s.num<=386 && !s.forme);
const legendary = new Set([144,145,146,150,151,243,244,245,249,250,251,377,378,379,380,381,382,383,384,385,386]);
const strong = species.filter(s=>s.bst>=599).map(s=>`${s.name} (${s.bst})`).join(', ');
const legends = species.filter(s=>legendary.has(s.num)).map(s=>s.name).join(', ');
const evolution = new Set(['deepseatooth','deepseascale','dragonscale','kingsrock','metalcoat','upgrade']);
const itemData = require('../local-data/firered-randomizer.json').items;
const frlgItems = new Set(itemData.map(i=>i.id));
const allowed = new Set(['berryjuice','whiteherb','mentalherb','smokeball',...evolution]);
const held = [...new Set([...dex.items.all().filter(i=>i.exists && i.gen<=3 && frlgItems.has(i.id) && !i.isBerry && !allowed.has(i.id)).map(i=>i.name),...itemData.filter(i=>i.num>=179 && i.num<=225 && !allowed.has(i.id)).map(i=>i.name),'Sacred Ash'])].sort().join(', ');
const inherited = source.slice(source.indexOf('## Standard IronMon Ruleset'),source.indexOf('## Super Kaizo IronMon'));
const moveSection = moves.slice(moves.indexOf('## Kaizo IronMon Ruleset'),moves.indexOf('## Super Kaizo IronMon'));
const text = `# Kaizo IronMON rules reference (FireRed / LeafGreen)

Reference only; this document does not claim that the prototype enforces every rule. Test win, repeatable catches, starter previews and Forest healing are development conveniences. User-requested evolution rerolls are project behavior.

Project restriction override: player move bans and prohibited held-item bans apply in every encounter, including the lab and wild battles, as requested. The source snapshot below retains its original lab exceptions for reference. Mimic/Metronome/Snatch exceptions remain legal; opponents are unrestricted. Prohibited bag items (including revival items, status flutes and battle boosts) cannot be used. Evolution items have no active evolution-use interface and cannot be equipped for battle.

Sources (downloaded 2026-11-20): [IronMON rules](https://gist.github.com/valiant-code/adb18d248fa0fae7da6b639e2ee8f9c1), [banned moves](https://gist.github.com/psydetrack/884443c4c4054decce2804bb513d8d45). The inherited Standard and Ultimate rules below apply unless overridden by Kaizo. Super Kaizo, Survival and RogueMon rules are excluded.

## FireRed / LeafGreen Pokémon restrictions

599+ original BST (cannot choose or catch; evolution exception applies): ${strong}.

Legendary, sublegendary and mythical Pokémon (normally prohibited): ${legends}.

One legendary may be declared among your three favorites only if it is below 600 BST; the separate 599+ ban still applies. Evolution into an otherwise prohibited Pokémon is allowed. A declared nemesis cannot be caught; its lab and evolution exceptions are in the rules below. Restrictions apply to the player, not randomized opponent parties.

## FireRed / LeafGreen held-item restrictions

After the lab the allowance is consumable held items (berries, Berry Juice, White Herb, Mental Herb), Smoke Ball, and evolution items used solely for evolution. Trade-evolution held items: Deep Sea Tooth, Deep Sea Scale, Dragon Scale, King's Rock, Metal Coat, Up-Grade. Evolution stones are used on the Pokémon; merely holding one has no evolution effect in FireRed. These exceptions do not implement trade or stone evolution in the current UI.

All remaining Gen III held-item entries in the engine's item catalogue are prohibited as ordinary held items: ${held}.

Lucky Egg, Sacred Ash, Leftovers, Soul Dew and Everstone are explicitly banned by the inherited rules; status-healing flutes cannot be used. Bag use and holding are different: healing items are battle-only, while PP Up / PP Max can be used outside battle. Focus Sash is banned but does not exist in Gen III. Lab exceptions are stated below.

## Complete inherited and Kaizo rules (source snapshot)

${inherited}
## Banned-move reference (source snapshot)

For FireRed / LeafGreen use the I–III rows applicable to FRLG. Whirlpool and Dive are HMs in other games and are not FRLG HM moves; later-generation rows are retained for reference and do not add moves to this Gen III engine.

${moveSection}
## Project level-up and evolution behavior

Randomized moves retain original FireRed level-up timings, including multiple moves at one level and the preset's starting-move additions. Each newly reached level offers its saved randomized move, with replace/skip choices. Pending choices are saved and must be resolved before continuing; no battle turn is spent. Evolution occurs after the battle if a level was gained and its original FireRed level condition is met, using this world's randomized evolution target. One evolution per battle, as in FireRed. Level-dependent branches use current stats or a saved random personality branch; Shedinja does not add a second party member. Stone, trade, friendship and beauty evolution are not automatically converted to level evolutions. Species attributes use the target's saved randomized world data; individual nature, IVs, gender and ability slot are rerolled, EVs reset, and moves replaced. Level, XP, held item, damage and status carry over.
`;
fs.writeFileSync(path.join(root,'KAIZO-RULES.md'),text);
