'use strict';

// This entry point loads no Showdown lobby, account, or network client code.
const $ = id => document.getElementById(id);
const stats = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const statNames = ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed'];
const statusNames = { brn: 'Burned', psn: 'Poisoned', tox: 'Badly poisoned', par: 'Paralyzed', slp: 'Asleep', frz: 'Frozen' };
const effectNames = { confusion: 'Confused', leechseed: 'Leech Seed', perishsong: 'Perish Song', partiallytrapped: 'Bound',
	focusenergy: 'Focus Energy', mustrecharge: 'Must recharge', lockedmove: 'Rampaging', substitute: 'Substitute',
	yawn: 'Drowsy', nightmare: 'Nightmare', attract: 'Infatuated', curse: 'Curse', ingrain: 'Ingrain' };
const weatherNames = { raindance: 'Rain', sunnyday: 'Harsh sunlight', sandstorm: 'Sandstorm', hail: 'Hail' };
const describeEffect = effect => `${effectNames[effect.id] || effect.name}${effect.duration ? ` (${effect.duration} turns)` : ''}`;
let data, run = null, chosenStarter = null, currentBattle = null, busy = false;
let mode = 'kaizo';
const modeBattles = { kaizo: null, simulator: null };
const simulatorSets = [];
const atlas = new Image(); atlas.src = '/map.png';
let mapTargets = [];
async function loadMap() {
 Object.assign(run, await api('progression', { id: run.id, action: 'view' }));
 currentBattle = null; modeBattles.kaizo = null; renderMap();
}
function renderMap() {
 if (mode !== 'kaizo') return;
 $('starters').hidden = true; $('arena').hidden = true; $('world-map').hidden = false;
 const p = run.progress;
 $('map-title').textContent = p.zoneInfo.name;
 $('map-terrain').textContent = `Terrain: ${{indoor:'Indoor',outdoor:'Outdoor',cave:'Cave',water:'Water / Beach'}[p.terrain] || p.terrain}`;
 const starter = run.starters[chosenStarter];
 $('map-player').textContent = `${starter.species} · Held item: ${run.heldItem || 'None'} · ${p.won.length} trainers defeated ? ${p.badges.length}/8 badges${p.champion ? " ? Champion defeated!" : ""}`;
 $('map-notice').textContent = p.warnings.join(' ');
 if (run.evolutionNotice) $('map-notice').textContent += ` ${run.evolutionNotice}`;
 if (run.tmNotice) $('map-notice').textContent += ` ${run.tmNotice}`;
 $('map-save-status').textContent = 'Saved locally after every action, including battles. Edit kaizo-map-game/data/progression-overrides.json to review locks.';
 const controls = $('map-controls'), connections = $('map-connections'); controls.replaceChildren(); connections.replaceChildren();
 const extraTrainers=$('map-extra-trainers');extraTrainers.replaceChildren();
 const healing = $('map-healing'); healing.replaceChildren();
 if (p.healingAvailable) button(healing, 'Fully heal', () => mapAction('heal'), busy || p.lost);
 const blocked = entry => busy || p.lost || entry.unavailable || entry.collected || entry.blockers.length > 0;
 if (p.wildAvailable) button(controls, 'Optional wild encounter', () => mapAction('wild'), busy || p.lost);
 const targets = [];
 for (const t of p.trainers) {
  const required = t.policy?.mandatory;
  const label = `${t.name} · ${t.numPokemon} Pokémon · Lv ${t.pokemonLevels.join('/')} · ${t.unavailable ? 'Defeated' : required ? 'Required' : 'Optional'}`;
  const b = button(t.mapOnly ? extraTrainers : controls, `${label} [${t.id}]`, () => mapAction('battle', t.id), blocked(t)); b.title = t.id;
  if (!t.mapOnly) targets.push({ ...t, label, action: 'battle', color: t.unavailable ? '#66dd88' : '#ff6464', disabled: blocked(t) });
 }
 for (const i of p.items) {
  const label = `Item${i.collected ? ' · Collected' : i.blockers.length ? ' · Trainer locked' : ''}`;
  const b = button(controls, `${label} [${i.id}]`, () => mapAction('collect', i.id), blocked(i)); b.title = `${i.id}: ${i.note}`;
  targets.push({ ...i, label: `${label}. ${i.note}`, action: 'collect', color: i.collected ? '#66dd88' : '#ffd467', disabled: blocked(i) });
 }
 for (const l of p.links) {
  const label = `${l.name}${l.blockers.length ? ' · Defeat blocking trainers first' : l.unavailable ? ' · Entry used' : ''}`;
  button(connections, `${label} [${l.id}]`, () => mapAction('travel', l.id), blocked(l));
  if (l.point) targets.push({ ...l, ...l.point, label, action: 'travel', color: '#62baff', disabled: blocked(l) });
 }
 const canvas = $('map-canvas'), ctx = canvas.getContext('2d'), [x,y,w,h] = p.zoneInfo.rect;
 const scale = Math.min(800 / w, Math.max(240, Math.min(400, window.innerHeight - 340)) / h); canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
 mapTargets = targets.map(t => ({ ...t, cx: (t.x-x)*scale, cy: (t.y-y)*scale }));
 function draw() {
  ctx.imageSmoothingEnabled = false; ctx.drawImage(atlas,x,y,w,h,0,0,canvas.width,canvas.height);
  for (const [index,t] of mapTargets.entries()) {
   ctx.beginPath(); ctx.arc(t.cx,t.cy,11,0,Math.PI*2); ctx.fillStyle = t.color; ctx.globalAlpha = t.disabled ? .55 : 1; ctx.fill(); ctx.globalAlpha = 1;
   ctx.strokeStyle = '#101820'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#101820'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(String(index+1),t.cx,t.cy+4);
   const idLabel = t.id;
   ctx.textAlign = 'left';
   const labelX = Math.max(3, Math.min(t.cx + 14, canvas.width - ctx.measureText(idLabel).width - 3));
   const labelY = Math.max(12, Math.min(t.cy - 14, canvas.height - 3));
   ctx.lineWidth = 3; ctx.strokeText(idLabel, labelX, labelY);
   ctx.fillStyle = '#ffffff'; ctx.fillText(idLabel, labelX, labelY);
  }
 }
 if (atlas.complete && atlas.naturalWidth) draw(); else atlas.onload = draw;
 renderBag();
}
async function mapAction(action, target) {
 if (busy) return; busy = true; showError(null); renderMap();
 try {
  const result = await api('progression', { id: run.id, action, target });
  if (action === 'battle' || action === 'wild') { currentBattle = result; renderBattle(); }
  else { Object.assign(run, result); renderMap(); if (result.collectedItem) $('map-save-status').textContent = `Collected ${result.collectedItem}. Saved locally.`; }
 } catch (error) { showError(error); }
 finally { busy = false; if (currentBattle) renderBattle(); else renderMap(); }
}

function switchMode(next) {
 if (busy) return;
 modeBattles[mode] = currentBattle; mode = next; currentBattle = modeBattles[mode];
 $('kaizo-tab').setAttribute('aria-pressed', mode === 'kaizo');
 $('simulator-tab').setAttribute('aria-pressed', mode === 'simulator');
 $('tm-test-menu').hidden = mode !== 'kaizo' || chosenStarter === null;
 $('simulator').hidden = mode !== 'simulator' || !!currentBattle;
 $('starters').hidden = mode !== 'kaizo' || !!currentBattle;
 $('arena').hidden = !currentBattle;
 $('world-map').hidden = true;
 $('bag-menu').hidden = mode === 'simulator' && !currentBattle;
 $('back').textContent = mode === 'simulator' ? 'Edit battle' : 'New run';
 showError(null);
 if (currentBattle) renderBattle();
 else if (mode === 'kaizo') renderStarters();
}

function setupSimulator() {
 function select(parent, label, choices, value) {
  const field = element('label', `${label} `, parent), input = element('select', undefined, field);
  for (const name of choices) { const option = element('option', name, input); option.value = name; }
  input.value = value; return input;
 }
 function number(parent, label, value, max) {
  const field = element('label', `${label} `, parent), input = element('input', undefined, field);
  input.type = 'number'; input.min = 1; input.max = max; input.value = value; return input;
 }
 for (const name of ['Player', 'Opponent']) {
  const card = element('article', undefined, $('simulator-teams')); element('h3', name, card);
  const species = select(card, 'Pokémon', data.species.map(p => p.name), 'Mew');
  const level = number(card, 'Level', 100, 100);
  const ability = select(card, 'Ability', data.abilities, 'Synchronize');
  const nature = select(card, 'Nature', data.natures, 'Hardy');
  const item = select(card, 'Held item', ['', ...data.items], '');
  const gender = select(card, 'Gender', ['M', 'F', 'N'], 'M');
  const moves = ['Psychic', 'Thunderbolt', 'Ice Beam', 'Recover'].map((move, i) => select(card, `Move ${i + 1}`, data.moves, move));
  element('p', 'Optional total stat overrides (blank uses normal stats with 31 IVs and 0 EVs).', card);
  const overrides = Object.fromEntries(stats.map((key, i) => [key, number(card, statNames[i], '', 9999)]));
  species.addEventListener('change', () => { ability.value = data.species.find(p => p.name === species.value).abilities[0]; });
  simulatorSets.push(() => ({ species: species.value, level: Number(level.value), ability: ability.value, nature: nature.value,
   item: item.value, gender: gender.value, moves: moves.map(m => m.value), evs: Object.fromEntries(stats.map(k => [k, 0])),
   customStats: Object.fromEntries(stats.filter(k => overrides[k].value !== '').map(k => [k, Number(overrides[k].value)])) }));
 }
 $('simulate').addEventListener('click', async () => {
  if (busy) return;
  busy = true; showError(null);
  try { currentBattle = await api('battle', { team: [simulatorSets[0]()], opponent: [simulatorSets[1]()], previous: modeBattles.simulator?.id }); $('simulator').hidden = true; renderBattle(); }
  catch (error) { showError(error); }
  finally { busy = false; if (currentBattle) renderBattle(); }
 });
}

function element(tag, text, parent) {
	const node = document.createElement(tag);
	if (text !== undefined) node.textContent = text;
	parent?.append(node);
	return node;
}
function showError(error) {
	$('error').hidden = !error;
	$('error').textContent = error?.message || '';
}
async function api(route, body) {
	const response = await fetch(`/api/${route}`, body === undefined ? {} : {
		method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
	});
	const result = await response.json();
	if (!response.ok) throw new Error(result.error || 'Local simulator request failed.');
	return result;
}
function button(parent, label, action, disabled = false) {
	const node = element('button', label, parent);
	node.disabled = disabled;
	node.addEventListener('click', action);
	return node;
}
const categorySymbol = category => ({ Physical: '\u2739 Physical', Special: '\u25ce Special', Status: '\u25c7 Status' }[category] || category);
function statPanel(parent, title, values, nature, baseStats) {
 const panel = element('section', undefined, parent);
 element('h4', title, panel);
 const row = element('div', undefined, panel); row.className = 'stats';
 stats.forEach((key, i) => element('div', `${statNames[i]}: ${values[key]}${data.natureDetails[nature]?.plus === key ? " +" : data.natureDetails[nature]?.minus === key ? " -" : ""}`, row));
 if (baseStats) element('div', `BST: ${stats.reduce((sum, key) => sum + baseStats[key], 0)}`, row);
}
function renderTeamIndicators(parent, members) {
 const strip = element('div', undefined, parent); strip.className = 'team-indicators';
 strip.setAttribute('role', 'img');
 strip.setAttribute('aria-label', `${members.filter(p => !p.fainted).length} of ${members.length} Pokemon remaining`);
 for (let i = 0; i < 6; i++) {
  const member = members[i];
  const ball = element('span', undefined, strip);
  ball.className = `team-ball ${!member ? 'empty' : member.fainted ? 'fainted' : member.status ? 'status' : 'healthy'}`;
  ball.title = !member ? 'Empty slot' : member.fainted ? 'Fainted' : member.status ? 'Status condition' : 'Ready';
 }
}

function renderPokemon(id, pokemon, trainer, scene = currentBattle) {
	const node = $(id); node.replaceChildren();
	element('h3', trainer, node);
	renderTeamIndicators(node, id === 'player' ? scene.team : scene.opponentTeam);
	const info = element('div', undefined, node); info.className = 'pokemon-info';
	element('p', `${pokemon.name} / Lv. ${pokemon.level}`, info);
	element('p', `Type: ${(pokemon.types || []).join(' / ')}`, info).className = 'pokemon-types';
	element('p', `Gender: ${{ M: 'Male ♂', F: 'Female ♀' }[pokemon.gender] || 'Genderless'}`, info).className = 'pokemon-gender';
	if (id === 'player' && pokemon.xpProgress) {
		const xp = pokemon.xpProgress;
		element('p', xp.needed ? `xp:${xp.current}/${xp.needed}` : 'xp:MAX', info).className = 'xp-indicator';
	}
	element('p', `Ability: ${pokemon.ability}`, info);
	if (id === 'player') element('p', `Held item: ${pokemon.item || 'None'}`, info);
	const stage = element('div', undefined, node); stage.className = `sprite-stage weather-${scene.weather || 'none'}`;
	const conditions = scene[id === 'player' ? 'playerConditions' : 'opponentConditions'] || [];
	renderStageEffects(stage, conditions, scene.weather);
	const sprite = element('img', undefined, stage);
	sprite.className = `pokemon-sprite${pokemon.fainted ? ' fainted' : ''}`;
	const substitute = pokemon.effects?.some(e => e.id === 'substitute') && !pokemon.fainted;
	sprite.alt = substitute ? `${pokemon.name}'s Substitute` : pokemon.name;
	if (substitute) sprite.classList.add('substitute-sprite');
	const spriteId = pokemon.sprite || pokemon.name.toLowerCase().replace(/[^a-z0-9]/g, '');
	sprite.src = `/sprites/gen3${id === 'player' ? '-back' : ''}${pokemon.shiny ? '-shiny' : ''}/${spriteId}.png`;
	if (substitute) sprite.src = `/effects/substitute${id === 'player' ? '-back' : ''}.png`;
	const health = element('progress', undefined, node); health.max = pokemon.maxhp; health.value = pokemon.hp;
	health.setAttribute('aria-label', `${pokemon.name} health`);
	element('p', `${pokemon.hp} / ${pokemon.maxhp} HP${pokemon.status ? ` · ${statusNames[pokemon.status] || pokemon.status}` : ''}${pokemon.fainted ? ' · Fainted' : ''}`, node);
	const effects = (pokemon.effects || []).filter(e => !['slp', 'brn', 'psn', 'tox', 'par', 'frz'].includes(e.id)).map(describeEffect);
	for (const [stat, stage] of Object.entries(pokemon.boosts || {})) if (stage) effects.push(`${statNames[stats.indexOf(stat)] || stat} ${stage > 0 ? '+' : ''}${stage}`);
	effects.push(...conditions.map(describeEffect));
	if (id === 'opponent') element('p', `BST: ${pokemon.bst}`, node);
	if (id === 'player' && pokemon.stats) {
		statPanel(node, 'Total stats', pokemon.stats, id === 'player' ? pokemon.nature : undefined, pokemon.baseStats);
	}
	if (id === 'opponent') {
		const list = element('ol', undefined, node); list.className = 'opponent-moves';
		for (const move of pokemon.moves) element('li', move.name, list);
	}
	if (effects.length) element('p', effects.join(' · '), node).className = 'effects';
}

function renderStageEffects(stage, conditions, weather) {
 if (weather) {
  const overlay = element('div', undefined, stage); overlay.className = `weather-overlay ${weather}`;
  overlay.setAttribute('aria-label', weatherNames[weather] || weather);
 }
 for (const condition of conditions) {
  if (condition.id === 'spikes') {
   const spikes = element('div', undefined, stage); spikes.className = 'hazard-spikes';
   spikes.setAttribute('role', 'img'); spikes.setAttribute('aria-label', `Spikes: ${condition.layers || 1} layer(s)`);
   for (let i = 0; i < (condition.layers || 1) * 3; i++) {
    const spike = element('img', undefined, spikes); spike.src = '/effects/spikes.png'; spike.alt = '';
   }
  } else if (['reflect', 'lightscreen', 'safeguard', 'mist'].includes(condition.id)) {
   const screen = element('div', undefined, stage); screen.className = `side-screen ${condition.id}`;
   screen.setAttribute('aria-label', condition.name);
  }
 }
}

async function animateSprite(side, frames, duration = 320) {
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	const sprite = $(side).querySelector('.pokemon-sprite');
	if (sprite) await sprite.animate(frames, { duration, easing: 'ease-in-out' }).finished;
}

// Replay only new protocol events, then show the authoritative engine snapshot.
async function animateTurn(previous, next) {
	const scene = structuredClone(previous);
	const visible = { player: scene.player[0], opponent: scene.opponent[0] };
	for (const [offset, line] of next.log.slice(previous.log.length).entries()) {
		for (const entry of next.dialogue.filter(entry => entry.line === previous.log.length + offset)) {
			element('p', entry.text, $('log'));
			$('log').scrollTop = $('log').scrollHeight;
			$('battle-status').textContent = entry.text.replaceAll('\n', ' ');
		}
		const [, command, actor, value] = line.split('|');
		const side = actor?.startsWith('p1') ? 'player' : actor?.startsWith('p2') ? 'opponent' : null;
        if (command === '-weather') {
         scene.weather = {RainDance: 'raindance', SunnyDay: 'sunnyday', Sandstorm: 'sandstorm', Hail: 'hail', none: ''}[actor] || '';
         for (const id of ['player', 'opponent']) renderPokemon(id, visible[id], id === 'player' ? 'Player' : 'Rival', scene);
        }
        if (side && (command === '-sidestart' || command === '-sideend')) {
         const key = side === 'player' ? 'playerConditions' : 'opponentConditions';
         const id = value.replace(/^move: /, '').toLowerCase().replace(/[^a-z0-9]/g, '');
         const old = scene[key].find(e => e.id === id);
         scene[key] = scene[key].filter(e => e.id !== id);
         if (command === '-sidestart') scene[key].push({ id, name: value.replace(/^move: /, ''), layers: (old?.layers || 0) + 1 });
         renderPokemon(side, visible[side], side === 'player' ? 'Player' : 'Rival', scene);
        }
		if (!side) continue;
		const pokemon = visible[side];
		if ((command === '-start' || command === '-end') && value === 'Substitute') {
			pokemon.effects = (pokemon.effects || []).filter(e => e.id !== 'substitute');
			if (command === '-start') pokemon.effects.push({ id: 'substitute', name: 'Substitute' });
			renderPokemon(side, pokemon, side === 'player' ? 'Player' : 'Rival', scene);
		} else if (command === 'move') {
			await animateSprite(side, [{ transform: 'translateX(0)' }, { transform: `translateX(${side === 'player' ? 35 : -35}px)` }, { transform: 'translateX(0)' }]);
		} else if (command === 'switch' || command === 'drag') {
			await animateSprite(side, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.2)' }], 180);
			pokemon.name = value.split(',')[0];
			pokemon.sprite = pokemon.name.toLowerCase().replace(/[^a-z0-9]/g, '');
			pokemon.shiny = value.split(', ').includes('shiny');
			pokemon.level = Number(/(?:^|, )L(\d+)/.exec(value)?.[1] || 100);
			if (side === 'player') { const member = next.team.find(p => p.name === pokemon.name); if (member) Object.assign(pokemon, member); }
			pokemon.fainted = false; pokemon.status = ''; pokemon.effects = [];
			if (side === 'opponent') pokemon.bst = next.opponent[0].bst;
			const condition = line.split('|')[4].split(' ')[0].split('/').map(Number);
			pokemon.hp = condition[0]; pokemon.maxhp = condition[1] || 100;
			renderPokemon(side, pokemon, side === 'player' ? 'Player' : 'Rival', scene);
			await animateSprite(side, [{ opacity: 0, transform: 'scale(.2)' }, { opacity: 1, transform: 'scale(1)' }]);
		} else if (command === '-formechange' || command === 'detailschange') {
			pokemon.name = value.split(',')[0];
			pokemon.sprite = pokemon.name.toLowerCase().replace(/[^a-z0-9]/g, '');
			renderPokemon(side, pokemon, side === 'player' ? 'Player' : 'Rival', scene);
		} else if (command === '-damage' || command === '-heal') {
			const condition = value.split(' ')[0].split('/').map(Number);
			pokemon.hp = condition[0]; pokemon.maxhp = condition[1] || pokemon.maxhp;
			renderPokemon(side, pokemon, side === 'player' ? 'Player' : 'Rival', scene);
			await animateSprite(side, command === '-damage' ? [{ opacity: 1 }, { opacity: .15, transform: 'translateX(8px)' }, { opacity: 1 }] : [{ filter: 'brightness(1)' }, { filter: 'brightness(2) drop-shadow(0 0 12px #78cf9a)' }, { filter: 'brightness(1)' }]);
		} else if (command === '-status' || command === '-curestatus') {
			pokemon.status = command === '-status' ? value : '';
			renderPokemon(side, pokemon, side === 'player' ? 'Player' : 'Rival', scene);
		} else if (command === 'faint') {
			await animateSprite(side, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(65px)' }], 450);
			pokemon.fainted = true;
			renderPokemon(side, pokemon, side === 'player' ? 'Player' : 'Rival', scene);
		}
	}
}
function renderBattle() {
 $('world-map').hidden = true;
	const battle = currentBattle;
	$('starters').hidden = true; $('arena').hidden = false;
	$('turn').textContent = `Turn ${battle.turn}`;
	renderPokemon('player', battle.player[0], 'Player');
	renderPokemon('opponent', battle.opponent[0], battle.trainerName || (mode === 'kaizo' ? 'Rival' : 'Opponent'));
	$('field-status').textContent = [battle.location ? `${battle.location.name} ? ${battle.location.terrain}` : '', battle.weather ? `${weatherNames[battle.weather] || battle.weather}${battle.weatherDuration ? ` (${battle.weatherDuration} turns)` : ''}` : '', ...(battle.fieldEffects || []).map(describeEffect)].filter(Boolean).join(' · ');
	$('actions').replaceChildren(); $('switches').replaceChildren(); $('battle-tools').replaceChildren(); $('test-tools').replaceChildren();
	$('battle-status').textContent = battle.ended ? (battle.winner === 'Player' ? 'Rival defeated! This is the end of the current demo.' : 'Run over. Start a new run to try again.') : battle.request?.forceSwitch ? 'Choose your next Pokémon.' : 'Choose a move or switch Pokémon.';
	if (battle.ended && mode === 'simulator') $('battle-status').textContent = `Battle ended: ${battle.winner || 'Tie'}`;
 if (battle.ended && mode === 'kaizo' && battle.winner === 'Player') $('battle-status').textContent = battle.escapeOutcome === 'catch' ? 'Caught! Your Pokémon has been replaced.' : battle.escapeOutcome === 'run' ? 'Escaped safely.' : 'Battle won. Return to the map to continue.';
 if (mode === 'kaizo') $('back').textContent = battle.ended && battle.winner === 'Player' ? 'Continue to map' : 'New run';
	if (!battle.ended) {
  button($('test-tools'), 'Win battle (test)', () => choose('testwin'), busy);
  if (battle.wild) {
   button($('battle-tools'), 'Run', () => choose('run'), busy);
   button($('battle-tools'), 'Catch and replace Pokémon', () => choose('catch'), busy);
  }
		const active = battle.request?.active?.[0];
		active?.moves.forEach((move, i) => {
   const ruleRestriction = battle.player[0].moves.find(m => m.id === move.id)?.ruleRestriction;
			const struggle = move.id === 'struggle';
			const forced = move.pp === undefined;
			const category = struggle ? 'Physical' : battle.player[0].moves.find(m => m.name === move.move)?.category || data.moveDetails[move.move]?.category;
			const accuracy = battle.player[0].moves.find(m => m.name === move.move)?.accuracy ?? data.moveDetails[move.move]?.accuracy;
			const accuracyText = accuracy === true ? 'Always hits' : typeof accuracy === 'number' ? `Acc. ${accuracy}%` : '';
			const detail = battle.player[0].moves.find(m => m.id === move.id);
            const moveButton = button($('actions'), '', () => choose(`move ${i + 1}`), busy || !!ruleRestriction || move.disabled || (!forced && !struggle && !move.pp));
            element('strong', move.move, moveButton).className = 'move-name';
            element('span', [detail?.type || data.moveDetails[move.move]?.type, detail?.category || category, accuracyText, forced ? 'Continue turn' : struggle ? 'No PP required' : `${move.pp}/${move.maxpp} PP`].filter(Boolean).join(' | '), moveButton).className = 'move-meta';
            if (ruleRestriction) {
             const reason=element('span', ruleRestriction, moveButton); reason.className='move-restriction';
             moveButton.setAttribute('aria-label', `${move.move}: ${ruleRestriction}`);
            }
            if (detail?.calledMove || detail?.terrainEffect) element('span', [detail.calledMove ? `Calls ${detail.calledMove}` : '',detail.terrainEffect].filter(Boolean).join(' | '),moveButton).className='move-context';
            const properties=element('span', undefined, moveButton);properties.className='move-properties';
            if (detail) element('span', detail.contact ? 'Contact' : 'No contact', properties);
            if (detail?.power != null) element('span', `Power: ${detail.power}`, properties).className=detail.variable?'move-power variable-power':'move-power';
            if (detail?.stab) { const star=element('span','\u2605',properties);star.title='STAB: 1.5\u00d7 damage';star.setAttribute('aria-label','Same type attack bonus'); }
            const multiplier=detail?.effectiveness;
            const symbol={2:'^',4:'^^',0.5:'\u2304',0.25:'\u2304\u2304',0:'X'}[multiplier];
            if (symbol) {
             const badge=element('span',symbol,properties);
             badge.className=`effectiveness ${multiplier===0?'immune':multiplier>1?'effective':'resisted'}`;
             badge.setAttribute('aria-label',`${multiplier}\u00d7 effectiveness`);
             badge.title=`${multiplier}\u00d7 effectiveness against the current opponent`;
            }
			moveButton.title = ruleRestriction || 'Base accuracy. Weather, abilities, accuracy and evasion can change the chance to hit.';
		});
		if (battle.team.length > 1) battle.team.forEach((pokemon, i) => button($('switches'), `${pokemon.name} · ${pokemon.hp}/${pokemon.maxhp}`, () => choose(`switch ${i + 1}`), busy || pokemon.fainted || battle.request?.side?.pokemon[i]?.active || !!active?.trapped));
	}
	$('log').replaceChildren();
	for (const entry of battle.dialogue) element('p', entry.text, $('log'));
	const explanations = $('explanations'); explanations.replaceChildren();
    const descriptions = data.descriptions;
    for (let i = 0; i < 5; i++) {
     const ability = i === 4;
     const name = ability ? battle.player[0].ability : battle.player[0].moves[i]?.name;
     const box = element('details', undefined, explanations);
     element('summary', name || 'Empty move slot', box);
     const key = (!ability && battle.player[0].moves[i]?.id) || (name || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^hiddenpower.+/, 'hiddenpower');
     element('p', name ? descriptions[ability ? 'abilities' : 'moves'][key] || '' : 'No move.', box);
    }
	$('log').scrollTop = $('log').scrollHeight;
	$('back').disabled = busy || !!battle.pendingLearning?.length;
 if (battle.pendingLearning?.length) {
  $('actions').replaceChildren(); $('switches').replaceChildren(); $('battle-tools').replaceChildren(); $('test-tools').replaceChildren();
  const entry = battle.pendingLearning[0], name = entry.name;
  $('battle-status').textContent = `Level ${entry.level}: learn ${name}?`;
  const moves = battle.team[0].moves;
  moves.forEach((m,i) => button($('actions'), `Replace ${m.name}`, () => choose(`learn ${i+1}`), busy));
  if (moves.length < 4) button($('actions'), `Learn ${name}`, () => choose(`learn ${moves.length+1}`), busy);
  button($('actions'), 'Skip this move', () => choose('learn 0'), busy);
 }
	renderBag();
}
function renderStarters() {
 if (run.progress?.rivalWon && !run.progress.lost) { renderMap(); return; }
 $('world-map').hidden = true;
 $('starters').hidden = false; $('arena').hidden = true;
 $('run-seed').textContent = `Run ${run.seed}`;
 $('starter-options').replaceChildren();
 run.starters.forEach((pokemon, index) => {
  const card = element('article', undefined, $('starter-options')); card.className = 'member';
  const image = element('img', undefined, card); image.src = `/sprites/gen3/${pokemon.sprite}.png`;
  image.alt = pokemon.species; image.width = 96; image.height = 96;
  element('h3', pokemon.species, card);
  element('p', `Level 5 ? ${pokemon.types.join(' / ')} ? ${pokemon.ability}`, card);
  element('p', `Held item: ${pokemon.item || 'None'}${pokemon.heldItemAllowed === false ? ' (Kaizo prohibited; stored in bag when chosen)' : ''}`, card);
  element('p', pokemon.moves.join(' | '), card);
  statPanel(card, 'Total stats', pokemon.stats, pokemon.nature, pokemon.baseStats);
  button(card, chosenStarter === index ? 'Selected' : `Choose ${pokemon.species}`, async () => {
   if (busy) return;
   busy = true; showError(null); renderStarters();
   try { Object.assign(run, await api('starter', { id: run.id, index })); chosenStarter = index; }
   catch (error) { showError(error); }
   finally { busy = false; renderStarters(); }
  }, busy || chosenStarter !== null);
 });
 const prep = $('preparation'); prep.replaceChildren();
 if (chosenStarter !== null) {
  element('p', 'Randomized lab item collected automatically. Prohibited starter held items are stored in your bag.', prep);
  element('p', `Held item: ${run.heldItem || 'None'}`, prep);
 }
 renderBag();
 $('next-encounter').disabled = busy || chosenStarter === null;
 $('new-run').disabled = busy;
 $('starter-status').textContent = chosenStarter === null ? 'Choose one starter to begin.' : `${run.starters[chosenStarter].species} is ready. Your next encounter is the rival.`;
}
async function manageItem(route, item) {
 if (busy) return;
 busy = true; showError(null); renderStarters();
 try {
  Object.assign(run, await api(route, { id: run.id, item }));
  run.starters[chosenStarter].item = run.heldItem;
 } catch (error) { showError(error); }
 finally { busy = false; renderStarters(); }
}
async function useOutsideItem(item, slot) {
 if (busy) return;
 busy=true;showError(null);
 try {Object.assign(run,await api('use-item',{id:run.id,item,slot}));}
 catch(error) {showError(error);}
 finally {busy=false;renderStarters();}
}
async function teachTM(item, slot) {
 if (busy) return;
 busy=true;showError(null);
 try {Object.assign(run,await api('teach',{id:run.id,item,slot}));}
 catch(error){showError(error);}
 finally {busy=false;renderStarters();}
}
function renderBag() {
 const tmMenu=$('tm-test-menu'), tmContents=$('tm-test-contents');
 tmMenu.hidden=mode !== 'kaizo' || chosenStarter === null;
 tmContents.replaceChildren();
 if (!tmMenu.hidden) {
  const learnset=run?.tmLearnset || [];
  element('p', "Seeded 50% TM compatibility (including moves already known).", tmContents);
  if (!learnset.length) element('p','No compatible TMs.',tmContents);
  for (const tm of learnset) element('p',`${tm.id.toUpperCase()}: ${tm.moveName} (${tm.type})`,tmContents);
 }

 const battle = currentBattle;
 const bag = battle ? battle.bag : run?.bag || [];
 const count = battle ? battle.healingCount : run?.healingCount || 0;
 $('bag-label').textContent = `Bag (${count} healing item${count === 1 ? '' : 's'})`;
 const contents = $('bag-contents'); contents.replaceChildren();
 const between = !battle && chosenStarter !== null;
 if (!bag.length) element('p', 'Your bag is empty.', contents);
 for (const item of bag) {
  const row = element('div', undefined, contents); row.className = 'toolbar';
  element('span', `${item.name} ? ${item.count}`, row);
  if (between && item.outsideUse) run.starters[chosenStarter].moves.forEach((move,slot)=>button(row, `Use on ${move}`, ()=>useOutsideItem(item.id,slot), busy));
  if (between && item.tm) {
   element('span', `${item.tm.moveName} (${item.tm.type})${item.tm.canLearn ? '' : ' - Cannot learn / already known'}`, row);
   const mon=run.starters[chosenStarter];
   if (item.tm.canLearn) mon.moves.forEach((move,slot)=>button(row, `Replace ${move}`, ()=>teachTM(item.id,slot), busy || !item.tm.canLearn));
   if (item.tm.canLearn && mon.moves.length<4) button(row,'Learn move',()=>teachTM(item.id,mon.moves.length),busy || !item.tm.canLearn);
  }
  if (between && !item.tm) button(row, item.canHold === false ? 'Not a legal held item' : 'Give to Pok?mon', () => manageItem('equip', item.id), busy || item.canHold === false);
  if (battle && !battle.ended && item.healing) {
   const medicine = ['ether', 'maxether', 'leppaberry'].includes(item.id);
   if (medicine) battle.player[0].moves.forEach((move, index) => button(row, `Restore ${move.name} PP`, () => choose('bag', {item: item.id, target: 0, move: index}), busy));
   else button(row, 'Use', () => choose('bag', {item: item.id, target: 0}), busy);
  }
 }
 if (between && run.heldItem) button(contents, 'Take held item', () => manageItem('equip', ''), busy);
 if (battle) element('p', 'Held items can only be changed between encounters.', contents);
}
function confirmNewRun() {
 const dialog = $('reset-confirm');
 dialog.returnValue = 'no';
 dialog.showModal();
 return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true }));
}
async function newRun() {
 if (busy) return;
 if (run && run.selected !== null && !run.progress?.lost && !currentBattle?.player?.[0]?.fainted && !(await confirmNewRun())) return;
 busy = true; showError(null);
 $('new-run').disabled = true; $('back').disabled = true;
 if (run && $('arena').hidden) renderStarters();
 try {
  run = await api('run', { previous: run?.id });
  modeBattles.kaizo = null;
  chosenStarter = null; currentBattle = null;
  renderStarters();
 } catch (error) { showError(error); }
 finally { busy = false; if (run && !currentBattle) renderStarters(); else if (currentBattle) renderBattle(); $('new-run').disabled = false; }
}
async function startBattle() {
 if (busy || chosenStarter === null) return;
 busy = true; showError(null); renderStarters();
 try {
  currentBattle = await api('encounter', { id: run.id });
  renderBattle();
 } catch (error) { showError(error); }
 finally { busy = false; if (currentBattle) renderBattle(); else renderStarters(); }
}
async function choose(choice, details = {}) {
	if (busy) return;
	busy = true; showError(null); renderBattle();
	try {
		const next = await api('choice', { id: currentBattle.id, choice, ...details });
  if (mode === 'kaizo' && choice === 'run' && next.escapeOutcome === 'run') {
   currentBattle = next; await loadMap();
  } else {
   await animateTurn(currentBattle, next); currentBattle = next;
  }
	}
	catch (error) { showError(error); }
	finally { busy = false; if (currentBattle) renderBattle(); else renderMap(); }
}
async function init() {
 try {
  data = await api('data');
  $('new-run').addEventListener('click', newRun);
  $('back').addEventListener('click', () => {
   if (busy) return;
   if (mode === 'kaizo' && currentBattle?.ended && currentBattle.winner === 'Player') loadMap().catch(showError);
   else if (mode === 'kaizo') newRun();
   else { modeBattles.simulator = currentBattle; currentBattle = null; $('arena').hidden = true; $('simulator').hidden = false; $('bag-menu').hidden = true; }
  });
  setupSimulator();
  $('kaizo-tab').addEventListener('click', () => switchMode('kaizo'));
  $('simulator-tab').addEventListener('click', () => switchMode('simulator'));
  $('next-encounter').addEventListener('click', startBattle);
  $('map-new-run').addEventListener('click', newRun);
  const canvas = $('map-canvas');
  function targetAt(event) {
   const r = canvas.getBoundingClientRect(), x = (event.clientX-r.left)*canvas.width/r.width, y = (event.clientY-r.top)*canvas.height/r.height;
   return mapTargets.filter(t => Math.hypot(t.cx-x,t.cy-y) < 16).sort((a,b) => Math.hypot(a.cx-x,a.cy-y)-Math.hypot(b.cx-x,b.cy-y))[0];
  }
  window.addEventListener('resize', () => { if (mode==='kaizo' && run?.progress && !currentBattle && !$('world-map').hidden) renderMap(); });
  canvas.addEventListener('click', e => { const t = targetAt(e); if (t && !t.disabled) mapAction(t.action,t.id); });
  canvas.addEventListener('mousemove', e => { canvas.title = targetAt(e)?.label || ''; });
  const saved = await api('resume');
  if (saved) {
   run = saved; chosenStarter = saved.selected; currentBattle = saved.battle;
   if (currentBattle) renderBattle(); else if (saved.progress.rivalWon) renderMap(); else renderStarters();
  } else await newRun();
 } catch (error) { showError(error); }
}
init();
