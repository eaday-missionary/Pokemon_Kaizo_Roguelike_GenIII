'use strict';
const fs = require('node:fs');
const path = require('node:path');
const text = fs.readFileSync(path.join(process.argv[2], 'src/data/pokemon/evolution.h'), 'utf8');
const data = {};
for (const [,name,body] of text.matchAll(/\[SPECIES_(\w+)\]\s*=\s*\{([\s\S]*?)\},?\s*(?=\[|\};)/g)) {
 data[name.toLowerCase().replace(/_/g,'')] = [...body.matchAll(/\{(EVO_\w+),\s*(\w+),\s*SPECIES_(\w+)\}/g)].map(([,method,parameter,target]) => ({method, parameter: /^\d+$/.test(parameter) ? Number(parameter) : parameter, target:target.toLowerCase().replace(/_/g,'')}));
}
if (!data.bulbasaur || data.bulbasaur[0].parameter !== 16) throw new Error('Invalid evolution import');
fs.writeFileSync(path.join(__dirname,'../local-data/firered-evolutions.json'), JSON.stringify(data,null,2)+'\n');
