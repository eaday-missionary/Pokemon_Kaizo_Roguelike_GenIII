'use strict';
// One-time import: node tools/import-randomizer-data.cjs ../.research
// Inputs: pret/pokefirered level_up_learnsets.h and UPR-ZX v4.6.0 Gen3Items.java.
const fs = require('node:fs');
const path = require('node:path');
const { Dex } = require('../dist/sim');
const root = process.argv[2];
const dex = Dex.mod('gen3');
const levels = {};
// The header contains both games; select FireRed before extracting declarations.
const header = fs.readFileSync(path.join(root, 'firered-learnsets.h'), 'utf8')
 .replace(/#if defined\(FIRERED\)([\s\S]*?)#elif defined\(LEAFGREEN\)[\s\S]*?#endif/g, '$1');
for (const [, name, body] of header.matchAll(/s(\w+)LevelUpLearnset\[\] = \{([\s\S]*?)\};/g)) {
 const id = name.toLowerCase();
 if (/^species\d+$/.test(id)) continue; // Unused internal Gen III slots.
 const species = dex.species.get(id);
 if (!species.exists) throw new Error(`Unknown species ${name}`);
 levels[species.id] = [...body.matchAll(/LEVEL_UP_MOVE\((\d+),/g)].map(m => Number(m[1]));
}
if (Object.keys(levels).length !== 386) throw new Error('Expected 386 learnsets');
const items = [...fs.readFileSync(path.join(root, 'Gen3Items.java'), 'utf8').matchAll(/public static final int (\w+) = (\d+);/g)]
 .map(([, id, num]) => ({ num: Number(num), id: id.toLowerCase(), name: dex.items.get(id).exists ? dex.items.get(id).name : id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase()) }));
fs.writeFileSync(path.join(__dirname, '../local-data/firered-randomizer.json'), JSON.stringify({ levels, items }, null, 2) + '\n');
