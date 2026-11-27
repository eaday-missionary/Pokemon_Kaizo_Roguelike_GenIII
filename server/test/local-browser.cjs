'use strict';

// Optional end-to-end smoke check using the locally installed Edge browser.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../local-battle.cjs');

async function main() {
	const browserPath = process.env.LOCAL_TEST_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
	if (!fs.existsSync(browserPath)) throw new Error('Set LOCAL_TEST_BROWSER to a Chromium browser executable.');
 const celadonTest=process.argv.includes('--celadon');
 const visualTest = process.argv.includes('--visual');
 const mapTest = process.argv.includes('--map') || visualTest || celadonTest;
 const screenshotDir = path.resolve(process.argv.find(arg=>arg.startsWith('--screenshots='))?.slice(14) || '.research/ui-compact/latest');
 const learningTest = process.argv.includes('--learning');
 const saveFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(),'kaizo-browser-save-')), 'current.json');
 if (mapTest) {
  const { createWorld, makeSet } = require('../local-randomizer.cjs');
  const { state } = require('../local-progression.cjs');
  const world = createWorld(9), starters = world.starters.map(s=>makeSet(world,s.species,100));
  starters[0] = { ...makeSet(world,'Mew',100), ability:'Shell Armor', moves:['psychic','flamethrower','thunderbolt','icebeam'] };
  require('../local-save.cjs').store(saveFile).write({id:'browser-map',world,starters,rivals:world.starters.map(s=>makeSet(world,s.species,8)),selected:0,bag:{},pickedUp:true,knowledge:{},progress:{...state({}),rivalWon:true,...(celadonTest?{zone:'celadon'}:{})}},null);
 }
 if (learningTest) {
  const {createWorld,makeSet} = require('../local-randomizer.cjs');
  const world=createWorld(9), mon={...makeSet(world,'Bulbasaur',14),moves:['dragonrage','splash','tackle','growl'],ability:'Shell Armor'};
  const foe={...makeSet(world,'Caterpie',1),moves:['splash'],ability:'Run Away'};
  require('../local-save.cjs').store(saveFile).write({id:'browser-learning',world,starters:[mon],rivals:[foe,foe,foe],selected:0,bag:{},knowledge:{},
   playerState:{hp:9999,status:'',statusState:{},experience:require('../local-growth.cjs').experience('FLUCTUATING',15)-1,pp:{}},progress:require('../local-progression.cjs').state({})},null);
 }
	const server = createServer({ saveFile: mapTest || learningTest ? saveFile : false });
	await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${server.address().port}`;
	const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gen3-local-browser-'));
	const browser = spawn(browserPath, [
		'--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
		'--disable-background-networking', '--disable-component-update', '--disable-sync',
		'--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
	], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
	let socket;
	try {
		const endpoint = await new Promise((resolve, reject) => {
			let output = '';
			const timeout = setTimeout(() => reject(new Error('Browser startup timed out.')), 20000);
			browser.on('error', error => { clearTimeout(timeout); reject(error); });
			browser.stderr.on('data', chunk => {
				output += chunk;
				const match = /DevTools listening on (ws:\/\/[^\s]+)/.exec(output);
				if (match) { clearTimeout(timeout); resolve(match[1]); }
			});
		});
		socket = new WebSocket(endpoint);
		await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
		const pending = new Map();
		let nextID = 0;
		const failures = [], requests = [];
		socket.onmessage = event => {
			const message = JSON.parse(event.data);
			if (message.id) {
				const task = pending.get(message.id); pending.delete(message.id);
				if (message.error) task.reject(new Error(message.error.message)); else task.resolve(message.result);
			} else if (message.method === 'Runtime.exceptionThrown') {
				failures.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
			} else if (message.method === 'Network.requestWillBeSent') {
				requests.push(message.params.request.url);
			}
		};
		function send(method, params = {}, sessionId) {
			const id = ++nextID;
			return new Promise((resolve, reject) => {
				const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Browser command timed out: ${method}`)); }, 15000);
				pending.set(id, {
					resolve(value) { clearTimeout(timer); resolve(value); },
					reject(error) { clearTimeout(timer); reject(error); },
				});
				socket.send(JSON.stringify({ id, method, params, sessionId }));
			});
		}
		const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
		const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
		const page = (method, params) => send(method, params, sessionId);
		await page('Runtime.enable'); await page('Network.enable'); await page('Page.enable');
		await page('Page.navigate', { url: origin });
		const evaluate = async expression => {
			const result = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
			if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
			return result.result.value;
		};
		const waitFor = expression => evaluate(`new Promise((resolve, reject) => {
			const deadline = Date.now() + 10000;
			const timer = setInterval(() => {
				let ready=false;
				try { ready=!!(${expression}); } catch(error) {
				 if(error.name!=='ReferenceError') {clearInterval(timer);reject(error);return;}
				}
				if (ready) { clearInterval(timer); resolve(true); }
				else if (Date.now() > deadline) { clearInterval(timer); reject(new Error('UI condition timed out')); }
			}, 40);
		})`);
        if (celadonTest) {
         await page('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
         await waitFor("run?.progress?.zone==='celadon' && !busy && atlas.complete && atlas.naturalWidth>0");
         assert.equal(await evaluate("mapTargets.some(t=>t.id==='celadon-rocket-grunt')"),false);
         assert.equal(await evaluate("document.querySelector('#map-extra-trainers button').checkVisibility()"),true);
         fs.mkdirSync(screenshotDir,{recursive:true});
         const {data:image}=await page('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
         fs.writeFileSync(path.join(screenshotDir,'celadon-grunt.png'),Buffer.from(image,'base64'));
         await evaluate("document.querySelector('#map-extra-trainers button').click()");
         await waitFor("!busy && currentBattle?.mapTrainerId==='celadon-rocket-grunt'");
         assert.equal(await evaluate('currentBattle.opponentTeam.length'),2);
         assert.equal(await evaluate('currentBattle.opponent[0].level'),30);
         await evaluate("choose('testwin')");await waitFor('!busy && currentBattle.ended');
         await evaluate('loadMap()');await waitFor('!busy && !currentBattle');
         assert.equal(await evaluate("document.querySelector('#map-extra-trainers button').disabled"),true);
         assert.deepEqual(failures,[]);
         console.log('Celadon browser passed: visible trainer button, no atlas marker, two opponents, level 30 and no rematch.');
         return;
        }
        if (visualTest) {
         fs.mkdirSync(screenshotDir,{recursive:true});
         const measurements={};
         const viewport=async(width,height)=>page('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
         async function capture(name) {
          await evaluate("document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))");
          await evaluate('window.scrollTo(0,0)');
          const {cssContentSize}=await page('Page.getLayoutMetrics');
          const shot=await page('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:cssContentSize.width,height:cssContentSize.height,scale:1}});
          fs.writeFileSync(path.join(screenshotDir,`${name}.png`),Buffer.from(shot.data,'base64'));
          measurements[name]=await evaluate(`(() => {
           const rect=id=>{const r=document.querySelector(id).getBoundingClientRect();return {width:Math.round(r.width),height:Math.round(r.height),bottom:Math.round(r.bottom)};};
           return {pageHeight:document.documentElement.scrollHeight,viewport:innerHeight,width:innerWidth,horizontalOverflow:document.documentElement.scrollWidth>innerWidth,map:rect('#map-canvas'),battle:rect('#arena'),player:rect('#player'),actions:rect('#actions'),moveSizes:[...document.querySelectorAll('#actions button')].map(b=>({width:Math.round(b.getBoundingClientRect().width),height:Math.round(b.getBoundingClientRect().height)}))};
          })()`);
          assert.equal(measurements[name].horizontalOverflow,false,name);
          if (process.argv.includes('--compact-check')) {
           const sizes=measurements[name].moveSizes;
           if (sizes.length) {
            assert.equal(new Set(sizes.map(s=>s.width)).size,1,`${name}: equal move widths`);
            assert.equal(new Set(sizes.map(s=>s.height)).size,1,`${name}: equal move heights`);
            assert.ok(sizes.every(s=>s.height<=140),`${name}: compact move cards`);
            assert.equal(await evaluate("[...document.querySelectorAll('#actions button')].every(b=>b.scrollHeight<=b.clientHeight+2)"),true,`${name}: no clipped move contents`);
           }
           if (name==='battle-desktop') assert.ok(measurements[name].pageHeight<=900,'desktop battle fits the viewport');
           if (name==='map-forest-desktop') assert.ok(measurements[name].pageHeight<=900,'desktop forest fits the viewport');
          }
         }
         await viewport(1440,900);
         await waitFor("run?.progress?.zone==='route1' && atlas.complete && atlas.naturalWidth>0 && !busy");
         await capture('map-route1-desktop');
         await evaluate("mapAction('travel','route1-viridian')");await waitFor('!busy');
         await evaluate("mapAction('travel','viridian-route2')");await waitFor('!busy');
         await evaluate("mapAction('travel','Viridian Forest:0:a')");await waitFor("!busy && run.progress.zone==='forest'");
         await capture('map-forest-desktop');
         await viewport(390,844);await capture('map-forest-mobile');
         await viewport(1440,900);
         await evaluate("mapAction('wild')");await waitFor('!busy && currentBattle?.wild');
         await waitFor("[...document.querySelectorAll('.pokemon-sprite')].every(img=>img.complete && img.naturalWidth>0)");
         await capture('battle-desktop');
         await viewport(390,844);await capture('battle-mobile');
         await viewport(1440,900);
         // Include terrain-dependent cards and a long ability restriction.
         await evaluate("(() => {const p=currentBattle.player[0];p.moves[0].ruleRestriction='Huge Power: physical attacks are restricted for this Pokemon original BST (525) under Kaizo rules.';p.moves[1].calledMove='Shadow Ball';p.moves[1].terrainEffect='30% flinch';renderBattle();})()");
         await capture('battle-long-cards-desktop');
         await viewport(390,844);await capture('battle-long-cards-mobile');
         assert.deepEqual(failures,[]);
         fs.writeFileSync(path.join(screenshotDir,'measurements.json'),JSON.stringify(measurements,null,2));
         console.log(`Visual browser passed. Screenshots: ${screenshotDir}`);
         console.log(JSON.stringify(measurements,null,2));
         return;
        }
        if (learningTest) {
         await waitFor("run?.id==='browser-learning' && !busy");
         await evaluate("document.querySelector('#next-encounter').click()");
         await waitFor("!busy && currentBattle && !currentBattle.ended");
         await evaluate("document.querySelector('#actions button').click()");
         await waitFor("!busy && currentBattle.pendingLearning.length===2");
         assert.equal(await evaluate("document.querySelector('#back').disabled"),true);
         assert.equal(await evaluate("document.querySelector('#actions button').textContent"),'Replace Dragon Rage');
         await evaluate("document.querySelector('#actions button').click()");
         await waitFor("!busy && currentBattle.pendingLearning.length===1");
         await page('Page.reload',{});
         await waitFor("!busy && currentBattle?.pendingLearning.length===1");
         await evaluate("[...document.querySelectorAll('#actions button')].find(b=>b.textContent==='Skip this move').click()");
         await waitFor("!busy && currentBattle.pendingLearning.length===0");
         assert.equal(await evaluate("document.querySelector('#back').disabled"),false);
         await evaluate("document.querySelector('#back').click()");
         await waitFor("!busy && run.progress.zone==='route1' && !document.querySelector('#world-map').hidden");
         assert.deepEqual(failures,[]);
         console.log('Learning browser passed: actual replacement/skip buttons, pending-choice reload, return to map.');
         return;
        }
        if (mapTest) {
         await waitFor("run?.progress?.zone === 'route1' && !document.querySelector('#world-map').hidden && atlas.complete && atlas.naturalWidth > 0");
         await evaluate("[...document.querySelectorAll('#map-controls button')].find(b=>b.textContent==='Optional wild encounter').click()");
         await waitFor("!busy && currentBattle?.wild");
         assert.equal(await evaluate("[...document.querySelectorAll('#battle-tools button')].length === 2 && [...document.querySelectorAll('#battle-tools button')].every(b=>b.checkVisibility())"),true);
         await evaluate("[...document.querySelectorAll('#battle-tools button')].find(b=>b.textContent==='Run').click()");
         await waitFor("!busy && !currentBattle && !document.querySelector('#world-map').hidden");
         assert.equal(await evaluate("document.querySelector('#map-title').textContent"),'Route 1');
         await evaluate("mapAction('travel','route1-viridian')"); await waitFor("!busy && run.progress.zone==='viridian'");
         assert.equal(await evaluate("mapTargets.filter(t=>t.action==='collect').length"),3);
         assert.equal(await evaluate("document.querySelector('#map-healing button').checkVisibility() && !document.querySelector('#map-healing button').disabled"),true);
         await evaluate("document.querySelector('#map-healing button').click()"); await waitFor('!busy');
         await evaluate("mapAction('travel','viridian-route2')"); await waitFor("!busy && run.progress.zone==='south'");
         await evaluate("mapAction('travel','Viridian Forest:0:a')");
         await waitFor("!busy && run.progress.zone==='forest'");
         assert.equal(await evaluate("document.querySelector('#map-title').textContent"),'Viridian Forest');
         assert.equal(await evaluate("document.querySelector('#map-healing button').checkVisibility() && !document.querySelector('#map-healing button').disabled"),true);
         await evaluate("document.querySelector('#map-healing button').click()"); await waitFor('!busy');
         assert.equal(await evaluate("mapTargets.filter(t=>t.action === 'battle').length"),5);
         // Exercise actual canvas hit testing, not only the parallel buttons.
         await evaluate("(() => { const c=document.querySelector('#map-canvas'),r=c.getBoundingClientRect(),t=mapTargets.find(t=>t.action==='collect'&&!t.disabled); c.dispatchEvent(new MouseEvent('click',{clientX:r.left+t.cx*r.width/c.width,clientY:r.top+t.cy*r.height/c.height})); })()");
         await waitFor("!busy && run.progress.collected.length===1");
         assert.equal(await evaluate("run.bag.reduce((n,i)=>n+i.count,0)"),1);
         await evaluate("(() => { const c=document.querySelector('#map-canvas'),r=c.getBoundingClientRect(),t=mapTargets.find(t=>t.id==='T1'); c.dispatchEvent(new MouseEvent('click',{clientX:r.left+t.cx*r.width/c.width,clientY:r.top+t.cy*r.height/c.height})); })()");
         await waitFor("!busy && currentBattle?.opponentTeam.length===2 && !document.querySelector('#arena').hidden");
         await evaluate("document.querySelector('.test-tools').open = true");
         assert.equal(await evaluate("[...document.querySelectorAll('#test-tools button')].find(b=>b.textContent==='Win battle (test)').checkVisibility()"),true);
         for(let turn=0;turn<100 && !await evaluate('currentBattle.ended');turn++) {
          await evaluate("(() => { const moves=currentBattle.player[0].moves; const best=moves.map((m,i)=>({...m,i})).filter(m=>m.pp && !m.ruleRestriction).sort((a,b)=>(b.effectiveness||0)-(a.effectiveness||0))[0]; return choose('move '+(best.i+1)); })()"); await waitFor('!busy');
         }
         assert.equal(await evaluate('currentBattle.winner'),'Player');
         await evaluate("document.querySelector('#back').click()");
         await waitFor("!document.querySelector('#world-map').hidden && run.progress.won.includes('T1')");
         assert.equal(await evaluate("document.querySelector('#map-healing button') !== null"),true);
         await evaluate("mapAction('battle','T5')"); await waitFor("!busy && currentBattle?.mapTrainerId==='T5'");
         await evaluate("[...document.querySelectorAll('#test-tools button')].find(b=>b.textContent==='Win battle (test)').click()");
         await waitFor("!busy && currentBattle?.ended");
         await evaluate("document.querySelector('#back').click()"); await waitFor("!busy && !currentBattle");
         await evaluate("mapAction('travel','Viridian Forest:1:a')"); await waitFor("!busy && run.progress.zone==='pewter'");
         assert.equal(await evaluate("run.progress.links.find(l=>l.id==='pewter-route3').blockers.length"),1);
         assert.equal(await evaluate("run.progress.links.find(l=>l.id==='Pewter Gym:0:a').blockers.includes('T6')"),true);
         for (const id of ['Viridian Forest:1:b','Viridian Forest:0:b','route2-viridian','viridian-route22']) {
          await evaluate(`mapAction('travel','${id}')`); await waitFor('!busy');
         }
         await evaluate("mapAction('battle','T6')");await waitFor('!busy && currentBattle');
         await evaluate("choose('testwin')");await waitFor('!busy && currentBattle.ended');
         await evaluate('loadMap()');await waitFor('!busy && !currentBattle');
         for (const id of ['route22-viridian','viridian-route2','Viridian Forest:0:a','Viridian Forest:1:a']) {
          await evaluate(`mapAction('travel','${id}')`);await waitFor('!busy');
         }
         await evaluate("mapAction('travel','Pewter Gym:0:a')"); await waitFor("!busy && run.progress.zone==='gym'");
         assert.equal(await evaluate("run.progress.links[0].blockers.length"),2);
         await evaluate("document.querySelector('#simulator-tab').click()");
         assert.equal(await evaluate("document.querySelector('#world-map').hidden"),true);
         await evaluate("document.querySelector('#kaizo-tab').click()");
         assert.equal(await evaluate("document.querySelector('#world-map').hidden"),false);
         await page('Page.reload',{});
         await waitFor("run?.progress?.zone==='gym' && !document.querySelector('#world-map').hidden");
         await page('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
         assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),true);
         assert.deepEqual(failures,[]);
         assert.deepEqual(requests.filter(url=>!url.startsWith(origin)&&url!=='about:blank'),[]);
         console.log('Map browser passed: canvas pickup, full trainer party, victory return, gym gate, mode tabs, reload/save, mobile layout, local assets.');
         return;
        }
        await waitFor("document.querySelectorAll('#starter-options .member').length === 3 && !busy");
        assert.equal(await evaluate("document.querySelector('#error').hidden"), true);
        assert.equal(await evaluate("document.querySelector('#next-encounter').disabled"), true);
        await waitFor("[...document.querySelectorAll('#starter-options img')].every(img => img.complete && img.naturalWidth > 0)");
        await evaluate("document.querySelector('#starter-options button').click()");
        await waitFor("!busy && !document.querySelector('#next-encounter').disabled");
        assert.equal(await evaluate("[...document.querySelectorAll('#starter-options button')].every(button => button.disabled)"), true);
        assert.equal(await evaluate("document.querySelector('#preparation button') === null"), true);
        await waitFor("!busy && run.pickedUp");
        assert.ok(await evaluate("run.bag.reduce((n, item) => n + item.count, 0) >= 1"));
        assert.equal(await evaluate("document.querySelector('#bag-label').textContent.includes(String(run.healingCount))"), true);
        await evaluate("window.pickupItem = run.bag[0]");
        if (await evaluate('window.pickupItem.canHold')) {
         await evaluate("document.querySelector('#bag-contents button').click()");
         await waitFor("!busy && run.heldItem === window.pickupItem.name");
         assert.equal(await evaluate("run.starters[0].item === window.pickupItem.name"), true);
        }
        await evaluate("document.querySelector('#next-encounter').click()");
        await waitFor("!busy && !document.querySelector('#arena').hidden && document.querySelectorAll('#actions button').length === 4");
        await waitFor("[...document.querySelectorAll('.pokemon-sprite')].every(img => img.complete && img.naturalWidth > 0)");
        assert.equal(await evaluate("currentBattle.player[0].level"), 5);
        assert.equal(await evaluate("document.querySelectorAll('.pokemon-types').length"), 2);
        assert.equal(await evaluate("document.querySelectorAll('.pokemon-gender').length"), 2);
        assert.equal(await evaluate("currentBattle.opponent[0].level"), 8);
        assert.equal(await evaluate("currentBattle.opponent[0].name === run.starters[1].species"), true);
        assert.equal(await evaluate("document.querySelectorAll('#explanations details').length"), 5);
        assert.equal(await evaluate("document.querySelectorAll('#opponent .opponent-moves li').length"), 4);
        assert.equal(await evaluate("[...document.querySelectorAll('#opponent .opponent-moves li')].every(item => item.textContent === 'Unknown')"), true);
        assert.equal(await evaluate("currentBattle.player[0].item === window.pickupItem.name || currentBattle.player[0].item === ''"), true);
        assert.equal(await evaluate("[...document.querySelectorAll('#bag-contents button')].some(button => button.textContent.includes('Give'))"), false);
        assert.equal(await evaluate("(() => { const p = currentBattle.player[0], n = data.natureDetails[p.nature], text = document.querySelector('#player .stats').textContent; return (!n.plus || text.includes(statNames[stats.indexOf(n.plus)] + ': ' + p.stats[n.plus] + ' +')) && (!n.minus || text.includes(statNames[stats.indexOf(n.minus)] + ': ' + p.stats[n.minus] + ' -')); })()"), true);
        await evaluate("document.querySelector('#actions button').click()");
        await waitFor("!busy && (currentBattle.turn > 1 || currentBattle.ended)");
        assert.equal(await evaluate("document.querySelector('#error').hidden"), true);
        assert.ok(await evaluate("document.querySelector('#log').textContent.length > 0"));
        // Preserve weather and hazard rendering on the randomized battle screen.
        for (const weather of ['raindance', 'sunnyday', 'sandstorm', 'hail']) {
         await evaluate(`currentBattle.weather = '${weather}'; renderBattle()`);
         assert.equal(await evaluate(`document.querySelectorAll('.weather-overlay.${weather}').length`), 2);
        }
        await evaluate("currentBattle.playerConditions = [{id:'spikes',name:'Spikes',layers:3}]; renderBattle()");
        assert.equal(await evaluate("document.querySelectorAll('#player .hazard-spikes img').length"), 9);
        await evaluate("window.previousSeed = run.seed; document.querySelector('#back').click()");
        if (await evaluate("document.querySelector('#reset-confirm').open")) {
         await evaluate("document.querySelector('#reset-confirm button[value=no]').click()");
         assert.equal(await evaluate('run.seed === window.previousSeed'), true);
         await evaluate("document.querySelector('#back').click()");
         await evaluate("document.querySelector('#reset-confirm button[value=yes]').click()");
        }
        await waitFor("!busy && !document.querySelector('#starters').hidden && run.seed !== window.previousSeed");
        assert.equal(await evaluate("chosenStarter"), null);
        assert.equal(await evaluate("document.querySelector('#next-encounter').disabled"), true);
        await evaluate("document.querySelector('#simulator-tab').click()");
        assert.equal(await evaluate("document.querySelector('#simulator').hidden"), false);
        await evaluate("document.querySelector('#simulate').click()");
        await waitFor("!busy && currentBattle && !document.querySelector('#arena').hidden");
        assert.equal(await evaluate("currentBattle.player[0].name"), 'Mew');
        assert.equal(await evaluate("document.querySelectorAll('#actions [aria-label=\"Same type attack bonus\"]').length"), 1);
        await evaluate("document.querySelector('#back').click()");
        assert.equal(await evaluate("document.querySelector('#simulator').hidden"), false);
        await evaluate("document.querySelector('#kaizo-tab').click()");
        assert.equal(await evaluate("document.querySelector('#starters').hidden"), false);
        await page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        assert.equal(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true);
		assert.deepEqual(failures, []);
		assert.deepEqual(requests.filter(url => !url.startsWith(origin) && url !== 'about:blank'), []);
		console.log('Browser passed: three starters, locked selection, rival battle, move controls, fresh run, mobile layout, no external requests or JavaScript errors.');
	} finally {
		socket?.close(); browser.kill();
		server.closeAllConnections();
		await new Promise(resolve => server.close(resolve));
	}
}
main().catch(error => { console.error(error); process.exitCode = 1; });
