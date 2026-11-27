'use strict';
const { createHash } = require('node:crypto');
const { Dex } = require('./dist/sim');
const dex = Dex.mod('gen3local');
const leaders = new Set(['T293','T296','T300','T308','T315','T323','T336','T345']);
function tmInfo(run, id) {
 if (!/^tm(?:0[1-9]|[1-4][0-9]|50)$/.test(id)) return null;
 const move = dex.moves.get(run.world.tms[Number(id.slice(2))-1]);
 const set = run.starters[run.selected];
 // A separate seed domain keeps compatibility independent of encounter RNG,
 // species, evolution, level-up moves, and the order in which TMs are viewed.
 const compatible = !!set && (createHash('sha256')
  .update(JSON.stringify(['gym-tm-compatibility-v1',run.world.seed,id]))
  .digest()[0] & 1) === 1;
 return { move:move.id, moveName:move.name, type:move.type, compatible,
  canLearn: compatible && !set.moves.some(m=>dex.moves.get(m).id===move.id) };
}
function tmLearnset(run) {
 if (run.selected == null || !run.world?.tms) return [];
 return run.world.tms.map((_,index)=>{
  const id=`tm${String(index+1).padStart(2,'0')}`;
  return {id,...tmInfo(run,id)};
 }).filter(tm=>tm.compatible);
}
function reward(run, trainerId) {
 if (!leaders.has(trainerId)) return;
 const rewards = run.tmRewards ||= {};
 if (rewards[trainerId]) return;
 const id = `tm${String(run.world.rng.int(50)+1).padStart(2,'0')}`;
 rewards[trainerId] = id;
 run.bag[id] = (run.bag[id] || 0)+1;
 const info=tmInfo(run,id);
 run.tmNotice=`Received ${id.toUpperCase()}: ${info.moveName}!`;
}
function teach(run, id, slot) {
 if (run.selected === null || run.battleId || run.progress?.lost) throw Error('TMs can only be used between battles in a live run.');
 const info=tmInfo(run,id), set=run.starters[run.selected];
 if (!info || !run.bag[id]) throw Error('That TM is unavailable.');
 if (!info.canLearn) throw Error('This Pokemon cannot learn this TM, or already knows the move.');
 if (!Number.isInteger(slot) || slot<0 || slot>3 || slot>set.moves.length) throw Error('Choose a move slot to replace.');
 if (set.localPPUps) {delete set.localPPUps[dex.moves.get(set.moves[slot] || '').id]; delete set.localPPUps[info.move];}
 set.moves[slot]=info.move;
 if (run.playerState) (run.playerState.pp ||= {})[info.move]=dex.moves.get(info.move).pp;
 run.bag[id]--;
 return `${set.species} learned ${info.moveName}!`;
}
module.exports={tmInfo,tmLearnset,reward,teach};
