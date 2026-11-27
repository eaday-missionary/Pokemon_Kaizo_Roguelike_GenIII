'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../../client/local/app.js'), 'utf8');
function fixture() {
 const nodes = new Map();
 const context = vm.createContext({
  run: {id:'original',selected:0,progress:{lost:false}}, busy:false,
  currentBattle:null, chosenStarter:0, mode:'kaizo', modeBattles:{}, calls:[],
  $: id => {
   if (!nodes.has(id)) nodes.set(id, {hidden:false,showModal(){this.open=true;},addEventListener(event, callback){this.close=callback;}});
   return nodes.get(id);
  },
  showError(error){if(error)throw error;}, renderStarters(){}, renderBattle(){}, renderMap(){},
  async api(route){context.calls.push(route);return {id:'new',selected:null};},
 });
 vm.runInContext(source.slice(source.indexOf('function confirmNewRun()'),source.indexOf('async function startBattle()')),context);
 return context;
}
test('new run preserves a live run on No or Escape, and resets only on Yes', async () => {
 const c=fixture(),dialog=c.$('reset-confirm');
 for (const choice of ['no','']) {
  const pending=c.newRun();assert.equal(dialog.open,true);
  dialog.returnValue=choice;dialog.close();await pending;
  assert.equal(c.run.id,'original');assert.equal(c.calls.length,0);
 }
 const pending=c.newRun();dialog.returnValue='yes';dialog.close();await pending;
 assert.equal(c.run.id,'new');assert.deepEqual(c.calls,['run']);
 // A prior Yes must never turn a subsequent Escape into approval.
 c.run={id:'another',selected:0,progress:{lost:false}};
 const canceled=c.newRun();assert.equal(dialog.returnValue,'no');dialog.close();await canceled;
 assert.equal(c.run.id,'another');
});
test('a lost run resets without confirmation',async()=>{
 const c=fixture();c.run.progress.lost=true;await c.newRun();
 assert.equal(c.run.id,'new');assert.equal(c.$('reset-confirm').open,undefined);
});
test('Run immediately loads the map without turn animation or a Continue click',async()=>{
 const c=fixture();c.currentBattle={id:'wild'};
 c.api=async()=>({ended:true,escapeOutcome:'run'});
 c.animateTurn=async()=>{throw Error('Escape must not wait for animation');};
 c.loadMap=async()=>{c.calls.push('map');c.currentBattle=null;};
 c.renderMap=()=>c.calls.push('renderMap');
 vm.runInContext(source.slice(source.indexOf('async function choose('),source.indexOf('async function init()')),c);
 await c.choose('run');assert.deepEqual(c.calls,['map','renderMap']);assert.equal(c.busy,false);
});
