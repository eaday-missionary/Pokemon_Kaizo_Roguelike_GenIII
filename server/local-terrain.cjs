"use strict";
// A zone/floor stays attached to the encounter through every turn and replay.
function location(run) {
 const zones=require('./local-progression.cjs').zones;
 if (!run.progress?.rivalWon) return {zone:'lab', name:'Pallet Town Laboratory', terrain:'indoor'};
 const zone=run.progress.zone, z=zones[zone];
 if (!z) throw Error(`Unknown battle location: ${zone}`);
 let terrain='outdoor';
 if (['moon','rock','seafoam','victory'].includes(z.area)) terrain='cave';
 else if (['route19','route20east','route20west','route21'].includes(z.area) || zone==='anneDeck') terrain='water';
 else if (z.kind==='gym' || ['anne','rocket','tower','mansion','silph','power','league','underground56','underground78'].includes(z.area)) terrain='indoor';
 return {zone,name:z.name,terrain};
}
module.exports={location};
