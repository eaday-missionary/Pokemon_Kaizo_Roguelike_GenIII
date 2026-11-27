'use strict';

// Local-only host: no Showdown server, accounts, matchmaking, or login server.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const { Battle, Dex, TeamValidator } = require('./dist/sim');
const { installBag, bagSnapshot, chooseBag } = require('./local-bag.cjs');
const { renderDialogue } = require('./local-dialogue.cjs');

const { installGrowth, totals, xpProgress } = require('./local-growth.cjs');

const descriptions = require('./local-data/firered-descriptions.json');
const { moveDisplay } = require('./local-move-display.cjs');
const { createWorld, makeSet, worldDex, trainerSpecies } = require('./local-randomizer.cjs');

const { inventory, pickup, equip, healingItem, itemName, observe, knownOpponent } = require('./local-run.cjs');
const progression = require('./local-progression.cjs');
const saves = require('./local-save.cjs');
const { moveRestriction, allowedHeldItem, installRestrictions } = require('./local-kaizo-rules.cjs');

const FORMAT = 'gen3roguelike';
const dex = Dex.mod('gen3');
const webRoot = path.resolve(__dirname, '../client/local');
const BOT_TEAM = [
	{ species: 'Swampert', ability: 'Torrent', item: 'Leftovers', moves: ['Surf', 'Earthquake', 'Ice Beam', 'Protect'] },
	{ species: 'Metagross', ability: 'Clear Body', item: 'Lum Berry', moves: ['Meteor Mash', 'Earthquake', 'Rock Slide', 'Psychic'] },
	{ species: 'Salamence', ability: 'Intimidate', item: 'Lum Berry', moves: ['Dragon Claw', 'Flamethrower', 'Earthquake', 'Rock Slide'] },
	{ species: 'Gengar', ability: 'Levitate', item: 'Leftovers', moves: ['Thunderbolt', 'Ice Punch', 'Psychic', 'Giga Drain'] },
	{ species: 'Snorlax', ability: 'Immunity', item: 'Leftovers', moves: ['Body Slam', 'Earthquake', 'Shadow Ball', 'Rest'] },
	{ species: 'Starmie', ability: 'Natural Cure', item: 'Leftovers', moves: ['Surf', 'Psychic', 'Thunderbolt', 'Ice Beam'] },
];

function catalogue() {
	const learnableMoves = species => {
		const moves = new Set();
		for (let s = species; s?.exists; s = s.prevo ? dex.species.get(s.prevo) : null) {
			for (const id of Object.keys(dex.data.Learnsets[s.id]?.learnset || {})) moves.add(dex.moves.get(id).name);
		}
		return [...moves].sort();
	};
	return {
		descriptions,
		species: dex.species.all().filter(s => s.exists && !s.battleOnly).map(s => ({
			name: s.name, abilities: Object.values(s.abilities), types: s.types, baseStats: s.baseStats, moves: learnableMoves(s),
		})),
		moves: [...new Map(dex.moves.all().filter(m => m.exists && m.num > 0 && m.num <= 354).map(m => [m.num, m.name])).values()],
		items: dex.items.all().filter(i => i.exists).map(i => i.name),
		abilities: dex.abilities.all().filter(a => a.exists).map(a => a.name),
		natures: dex.natures.all().map(n => n.name),
		natureDetails: Object.fromEntries(dex.natures.all().map(n => [n.name, { plus: n.plus, minus: n.minus }])),
		moveDetails: Object.fromEntries(dex.moves.all().filter(m => m.exists).map(m => [m.name, { category: m.category, pp: m.pp, accuracy: m.accuracy, type: m.type }])),
	};
}

// Normal simulator and historical replay policy. New Kaizo encounters dispatch
// to the imported FireRed score scripts, which use the seeded battle RNG.
// Neither policy reads the player's selected action.
function botChoice(battle) {
	const side = battle.p2;
	const request = side.activeRequest;
	if (!request || request.wait) return null;
	if (request.forceSwitch) {
		const candidates = side.pokemon.map((p, i) => ({ p, i })).filter(({ p }) => !p.fainted && !p.isActive);
		candidates.sort((a, b) => b.p.hp / b.p.maxhp - a.p.hp / a.p.maxhp);
		return candidates.length ? `switch ${candidates[0].i + 1}` : 'pass';
	}
	if (battle.kaizo && battle.aiVersion !== 0) return require('./local-ai.cjs').chooseMove(battle);
	const user = side.active[0];
	const target = battle.p1.active[0];
	const choices = request.active[0].moves.map((entry, index) => {
		if (entry.disabled || entry.pp === 0) return { index, score: -Infinity };
		const move = battle.dex.moves.get(entry.id);
		let score = 12;
		if (move.category !== 'Status') {
			const power = move.basePower || (move.damage ? 70 : 40);
			const effectiveness = dex.getImmunity(move.type, target.types) ? 2 ** dex.getEffectiveness(move.type, target.types) : 0;
			score = power * effectiveness * (user.hasType(move.type) ? 1.5 : 1) * (move.accuracy === true ? 1 : move.accuracy / 100);
			if (target.hasAbility('Levitate') && move.type === 'Ground') score = 0;
		} else if (move.heal || move.id === 'rest') {
			score = user.hp < user.maxhp * 0.4 ? 160 : 0;
		} else if (move.status) {
			score = target.status ? 0 : 55;
		}
		return { index, score };
	});
	choices.sort((a, b) => b.score - a.score);
	return `move ${choices[0].index + 1}`;
}

function advanceBot(battle) {
	for (let n = 0; n < 12 && !battle.ended; n++) {
		if (battle.p2.isChoiceDone()) break;
		const choice = botChoice(battle);
		if (!choice) break;
		if (!battle.choose('p2', choice)) throw new Error('Bot could not choose a legal action.');
		if (!battle.p1.isChoiceDone()) break;
	}
}

function opponentTeam(entries) {
 if (!Array.isArray(entries) || !entries.length || entries.length > 6) throw new Error('Choose one to six opponent Pokemon.');
 return entries.map(entry => {
  const species = dex.species.get(entry.species);
  if (!species.exists || species.battleOnly || !Number.isInteger(entry.level) || entry.level < 1 || entry.level > 100) throw new Error('Invalid opponent species or level.');
  const preset = BOT_TEAM.find(p => p.species === species.name);
  if (preset) return { ...preset, moves: [...preset.moves], level: entry.level };
  const set = { species: species.name, ability: species.abilities[0], level: 100, moves: [] };
  const validator = new TeamValidator(FORMAT), candidates = new Set();
  for (let s = species; s?.exists; s = s.prevo ? dex.species.get(s.prevo) : null) {
   for (const move of Object.keys(dex.data.Learnsets[s.id]?.learnset || {})) candidates.add(move);
  }
  if (species.id === 'smeargle') candidates.add('tackle');
  const legal = [...candidates].filter(move => !validator.validateTeam([{ ...set, moves: [move] }]));
  legal.sort((a, b) => dex.moves.get(b).basePower - dex.moves.get(a).basePower);
  for (const move of legal) {
   if (!validator.validateTeam([{ ...set, moves: [...set.moves, move] }])) set.moves.push(move);
   if (set.moves.length === 4) break;
  }
  if (!set.moves.length) throw new Error('Opponent has no legal moves.');
  set.level = entry.level;
  return set;
 });
}
function createBattle(team, opponent) {
	if (!Array.isArray(team) || team.length < 1 || team.length > 6) throw new Error('Choose one to six Pokémon.');
	const validate = entries => {
		for (const set of entries) if (set.ability && !dex.abilities.get(set.ability).exists) return ['Choose a Gen III ability.'];
		return new TeamValidator(FORMAT).validateTeam(entries.map(set => ({ ...set, ability: dex.species.get(set.species).abilities[0] })));
	};
	const errors = validate(team);
	if (errors?.length) throw new Error(errors.join('\n'));
	const customOpponent = opponent?.some(p => Array.isArray(p.moves));
	if (customOpponent) {
		const errors = validate(opponent);
		if (errors?.length) throw new Error(errors.join('\n'));
	}
	for (const set of [...team, ...(customOpponent ? opponent : [])]) {
		if (set.customStats && Object.entries(set.customStats).some(([key, value]) => !['hp', 'atk', 'def', 'spa', 'spd', 'spe'].includes(key) || !Number.isInteger(value) || value < 1 || value > 9999)) throw new Error('Stats must be integers from 1 to 9999.');
	}
	const battle = new Battle({
		formatid: FORMAT, seed: `gen3,${randomBytes(4).readUInt32LE()}`,
		p1: { name: 'Player', team },
		p2: { name: 'Trainer AI', team: customOpponent ? opponent : opponent ? opponentTeam(opponent) : BOT_TEAM.slice(0, team.length).map(p => ({ ...p, moves: [...p.moves] })) },
	});
	for (const p of battle.getAllPokemon()) {
		const custom = p.set.customStats;
		if (!custom) continue;
		for (const key of ['atk', 'def', 'spa', 'spd', 'spe']) if (custom[key]) p.baseStoredStats[key] = p.storedStats[key] = custom[key];
		if (custom.hp) p.hp = p.maxhp = p.baseMaxhp = custom.hp;
	}
	installBag(battle);
	installGrowth(battle);
	advanceBot(battle);
	return battle;
}

function createKaizoBattle(run, encounter = {}) {
 const battle = new Battle({ seed: encounter.seed || `gen3,${randomBytes(4).readUInt32LE()}`, format: { ...Dex.formats.get(FORMAT), ruleset: [], onBegin() {
		for (const side of this.sides) for (const pokemon of side.pokemon) {
			if (side === this.p1) installRestrictions(this,pokemon);
			pokemon.ppUps = pokemon.baseMoveSlots.map((slot,index) => side === this.p1 ? (run.starters[run.selected].localPPUps?.[slot.id] || 0) : 0);
   for (const [index,slot] of pokemon.baseMoveSlots.entries()) slot.pp = slot.maxpp = this.calculatePP(this.dex.moves.get(slot.id),pokemon.ppUps[index]);
		}
  const saved = run.playerState, p = this.p1.pokemon[0];
  if (saved && !saved.fullHeal) {
   p.hp = saved.evolutionDamage === undefined ? Math.min(p.maxhp, saved.hp) : Math.max(1,p.maxhp-saved.evolutionDamage);
   // Existing status is loaded before switch-in effects; setStatus() rejects
   // inactive Pokémon and would reroll sleep or recheck an existing immunity.
   if (saved.status) {
    p.status = saved.status;
    p.statusState = this.initEffectState({ id: saved.status, target: p, ...saved.statusState });
   }
   for (const slot of p.baseMoveSlots) if (saved.pp[slot.id] !== undefined) slot.pp = saved.pp[slot.id];
  }
	} } });
	battle.dex = worldDex(run.world);
	battle.battleLocation = encounter.location || require('./local-terrain.cjs').location(run);
	battle.randomWorld = run.world;
	battle.kaizo = true;
	battle.wild = !!encounter.wild;
	battle.rival = !encounter.trainerId && !battle.wild;
	battle.mapTrainerId = encounter.trainerId || null;
 battle.aiVersion=encounter.aiVersion ?? 1;
 battle.aiProfile=battle.wild?{flags:0}:encounter.aiProfile || (encounter.trainerId ? progression.trainers.find(t=>t.id===encounter.trainerId)?.aiProfile : null) || {flags:7,sourceTrainer:'TRAINER_RIVAL_OAKS_LAB_SQUIRTLE'};
	battle.run = run;
	battle.knowledge = run.knowledge ||= {};
	run.bag ||= {};
 const playerSet = structuredClone(run.starters[run.selected]);
 if (!allowedHeldItem(playerSet.item)) { equip(run, ''); playerSet.item = ''; }
	battle.setPlayer('p1', { name: 'Player', team: [playerSet] });
	// The preset keeps the rival's starter: Bulbasaur slot -> Charmander slot -> Squirtle slot.
 const enemyTeam = structuredClone(encounter.team || [run.rivals[(run.selected + 1) % 3]]);
 if (!battle.wild) for (let i=0;i<enemyTeam.length;i++) {
  const set = enemyTeam[i], name = trainerSpecies(run.world,set.species,set.level);
  if (name !== set.species) enemyTeam[i] = makeSet(run.world,name,set.level,{item:set.item});
 }
	battle.setPlayer('p2', { name: encounter.name || 'Rival', team: enemyTeam });
	installBag(battle, run.bag);
	installGrowth(battle);
 if (run.playerState) battle.p1.pokemon[0].experience = run.playerState.experience;
	advanceBot(battle);
	return battle;
}

function snapshot(battle) {
	if (battle.kaizo) {
		observe(battle);
		const p = battle.p1.pokemon[0];
		battle.run.starters[battle.run.selected].item = itemName(p.item);
	}
	const effects = states => Object.entries(states).map(([id, state]) => ({
		id, name: battle.dex.conditions.get(id).name || id, duration: state.duration, layers: state.layers,
	}));
	const pokemon = p => ({ types: p.getTypes(), gender: p.gender, item: itemName(p.item), nature: p.set.nature, ability: battle.dex.abilities.get(p.ability).name, level: p.level, bst: Object.values(p.baseSpecies.baseStats).reduce((a,b)=>a+b,0), ...(p.side === battle.p1 ? {stats: totals(p)} : {}), ...(p.side === battle.p1 ? { baseStats: p.baseSpecies.baseStats, evs: { ...p.set.evs }, experience: p.experience, xpProgress: xpProgress(p) } : {}), name: p.species.name, sprite: p.species.id, shiny: p.shiny, hp: p.hp, maxhp: p.maxhp,
		status: p.status, fainted: p.fainted, effects: effects(p.volatiles), boosts: { ...p.boosts },
		moves: p.moveSlots.map(m => ({ ruleRestriction: moveRestriction(battle,p,m.id), id: m.id, name: m.move, category: battle.dex.moves.get(m.id).category, accuracy: battle.dex.moves.get(m.id).accuracy, pp: m.pp, maxpp: m.maxpp, ...moveDisplay(battle, p, p.side.foe.active[0], m.id) })),
		...(battle.kaizo && p.side === battle.p2 ? knownOpponent(battle, p) : {}),
	});
	// Both teams are local: retain exact HP rather than public rounded HP bars.
	const log = [];
	for (let i = 0; i < battle.log.length; i++) {
		const line = battle.log[i];
		if (line.startsWith('|split|')) {
			log.push(battle.log[i + 1]);
			i += 2;
		} else {
			log.push(line);
		}
	}
	return {
		location: battle.battleLocation || {name:"Simulator",terrain:"indoor"}, kaizo: !!battle.kaizo, pendingLearning: (battle.pendingLearning || []).map(e => ({...e,name:battle.dex.moves.get(e.move).name})), wild: !!battle.wild, escapeOutcome: battle.escapeOutcome, trainerName: battle.p2.name, mapTrainerId: battle.mapTrainerId, turn: battle.turn, ended: battle.ended, winner: battle.winner,
		player: battle.p1.active.map(pokemon), opponent: battle.p2.active.map(pokemon),
		opponentTeam: battle.p2.pokemon.map(p => ({ fainted: p.fainted, status: p.status })),
		team: battle.p1.pokemon.map(pokemon), request: battle.p1.activeRequest, log, dialogue: renderDialogue(log),
		bag: battle.kaizo ? inventory(battle.run).bag : bagSnapshot(battle),
		healingCount: battle.kaizo ? inventory(battle.run).healingCount : 0, weather: battle.field.weather,
		weatherDuration: battle.field.weatherState.duration,
		fieldEffects: effects(battle.field.pseudoWeather),
		playerConditions: effects(battle.p1.sideConditions), opponentConditions: effects(battle.p2.sideConditions),
	};
}

function learnMove(battle, choice) {
 const entry = battle.pendingLearning?.[0], p = battle.p1.pokemon[0];
 if (!entry) throw new Error('No move is waiting to be learned.');
 if (choice) {
  const index = choice-1, move = battle.dex.moves.get(entry.move);
  if (index > p.baseMoveSlots.length || p.baseMoveSlots.some(m => m.id === move.id)) throw new Error('Invalid move slot.');
  const slot = {move:move.name,id:move.id,pp:move.pp,maxpp:move.pp,target:move.target,disabled:false,disabledSource:'',used:false};
  p.baseMoveSlots[index] = slot; p.moveSlots[index] = {...slot};
  if (p.set.localPPUps) {delete p.set.localPPUps[dex.moves.get(p.set.moves[index] || '').id]; delete p.set.localPPUps[move.id];}
  p.set.moves[index] = move.id; p.ppUps[index] = 0;
  battle.add('-message', `${p.name} learned ${move.name}!`);
 }
 battle.pendingLearning.shift();
 if (!battle.ended) battle.makeRequest(battle.requestState || 'move');
}
async function readJSON(req) {
	let body = '';
	for await (const chunk of req) {
		body += chunk;
		if (body.length > 100000) throw new Error('Request is too large.');
	}
	return JSON.parse(body || '{}');
}

function createServer(options = {}) {
	const battles = new Map();
	const runs = new Map();
 const disk = options.saveFile === false ? null : saves.store(options.saveFile);
 const journals = new Map();
 let latestId = null;
 function persist(run) { if (disk) disk.write(run, run.battleId ? journals.get(run.battleId) : null); }
 function startEncounter(run, encounter = {}) {
  encounter={...encounter,aiVersion:1,location:require('./local-terrain.cjs').location(run)};
  const checkpoint = saves.pack(run), battle = createKaizoBattle(run, encounter), id = randomUUID();
  battles.set(id, battle); run.battleId = id;
  journals.set(id, { checkpoint, encounter: { ...encounter, seed: battle.prngSeed }, actions: [] });
  return { id, ...snapshot(battle) };
 }
 function applyChoice(battle, action) {
  if (/^learn [0-4]$/.test(action.choice)) learnMove(battle, Number(action.choice.slice(6)));
  else if (['testwin','run','catch'].includes(action.choice)) {
   if (action.choice !== 'testwin' && !battle.wild) throw new Error('Only wild encounters allow running or catching.');
   if (action.choice !== 'testwin') battle.escapeOutcome = action.choice;
   battle.win('p1');
  } else if (action.choice === 'bag') chooseBag(battle, action.item, action.target, action.move);
  else if (!battle.choose('p1', action.choice)) throw new Error(battle.p1.choice.error || 'That action is unavailable.');
  advanceBot(battle); snapshot(battle);
 }
 function restore() {
  if (latestId) return runs.get(latestId);
  const saved = disk?.read(); if (!saved) return null;
  let run = saved.run;
  if (saved.active) {
   run = saves.unpack(saved.active.checkpoint);
   const battle = createKaizoBattle(run, {...saved.active.encounter,location:saved.active.encounter.location || {zone:"legacy",name:"Saved battle",terrain:"indoor"},aiVersion:saved.active.encounter.aiVersion ?? 0}), id = saved.run.battleId;
   snapshot(battle);
   for (const action of saved.active.actions) applyChoice(battle, action);
   battles.set(id, battle); journals.set(id, saved.active); run.battleId = id;
  }
  latestId = run.id; runs.set(run.id, run); return run;
 }
	const server = http.createServer(async (req, res) => {
		const respond = (code, body) => {
			res.writeHead(code, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify(body));
		};
		try {
			// Block other websites from controlling the local simulator.
			const ownOrigin = `http://${req.headers.host}`;
			if (req.headers.origin && req.headers.origin !== ownOrigin) return respond(403, { error: 'Local requests only.' });
			if (!/^127\.0\.0\.1:\d+$/.test(req.headers.host || '')) return respond(403, { error: 'Open the simulator using 127.0.0.1.' });
			if (req.method === 'GET' && req.url === '/api/data') return respond(200, catalogue());
   if (req.method === 'GET' && req.url === '/api/resume') {
    const run = restore();
    if (run) collectLabItem(run);
    return respond(200, run ? { ...runResponse(run), ...progression.view(run), battle: run.battleId ? { id: run.battleId, ...snapshot(battles.get(run.battleId)) } : null } : null);
   }
   function collectLabItem(run) {
    // Older saves may still have the former optional pickup outstanding.
    // Leave active replay checkpoints intact until their battle finishes.
    if (run.selected !== null && !run.battleId && !run.pickedUp) { pickup(run); persist(run); }
   }
   function runResponse(run) {
    const calculator = new Battle({formatid:FORMAT});
    const starterStats = run.starters.map(s => {
     const species = worldDex(run.world).species.get(s.species);
     const stats = calculator.spreadModify(species.baseStats,s);
     if (species.maxHP) stats.hp = species.maxHP;
     return stats;
    });
    calculator.destroy();
    return { id: run.id, seed: run.world.seed, selected: run.selected, evolutionNotice:run.evolutionNotice, tmNotice:run.tmNotice, starters: run.starters.map((s,i) => ({ ...s,
     heldItemAllowed: allowedHeldItem(s.item), stats: starterStats[i], baseStats: run.world.species[dex.species.get(s.species).id].baseStats, types: run.world.species[dex.species.get(s.species).id].types,
     moves: s.moves.map(m => dex.moves.get(m).name), sprite: dex.species.get(s.species).id })) };
   }
   if (req.method === 'POST' && req.url === '/api/progression') {
    const { id, action, target } = await readJSON(req), run = runs.get(id);
    if (!run) throw new Error('Run expired. Reload to restore your local save.');
    collectLabItem(run);
    let result;
    if (action === 'travel') result = progression.travel(run, target);
    else if (action === 'collect') result = progression.collect(run, target);
    else if (action === 'battle') result = startEncounter(run, progression.encounter(run, target));
    else if (action === 'wild') result = startEncounter(run, progression.wildEncounter(run));
    else if (action === 'heal') result = progression.heal(run);
    else if (action === 'view') result = progression.view(run);
    else throw new Error('Unknown progression action.');
    persist(run); return respond(200, ['battle','wild'].includes(action) ? result : {...runResponse(run),...result});
   }
			if (req.method === 'POST' && req.url === '/api/run') {
				const { previous } = await readJSON(req);
				const old = runs.get(previous);
				if (old?.battleId && battles.has(old.battleId)) { battles.get(old.battleId).destroy(); battles.delete(old.battleId); }
				runs.delete(previous);
				const world = createWorld(), id = randomUUID();
				const starters = world.starters.map(s => makeSet(world, s.species, 5, { item: s.item }));
				const rivals = world.starters.map(s => makeSet(world, s.species, 8, { trainer: true }));
				if (runs.size >= 50) runs.delete(runs.keys().next().value);
				const run = { id, world, starters, rivals, selected: null, bag: {}, knowledge: {}, pickedUp: false };
    runs.set(id, run); latestId = id; progression.state(run); persist(run);
				return respond(200, runResponse(run));
			}
			if (req.method === 'POST' && req.url === '/api/starter') {
				const { id, index } = await readJSON(req), run = runs.get(id);
				if (!run) throw new Error('Run expired. Start a new run.');
				if (run.selected !== null) throw new Error('Your starter is already chosen.');
				if (!Number.isInteger(index) || index < 0 || index > 2) throw new Error('Choose a starter from 1 to 3.');
				run.selected = index;
    if (!allowedHeldItem(run.starters[index].item)) equip(run, '');
    pickup(run);
    persist(run);
				return respond(200, { selected: index, ...inventory(run) });
			}
   if (req.method === 'POST' && req.url === '/api/use-item') {
    const {id,item,slot}=await readJSON(req), run=runs.get(id);
    if (!run) throw Error('Run expired. Reload your save.');
    require('./local-run.cjs').useOutsideItem(run,item,slot);
    persist(run);return respond(200,{...runResponse(run),...progression.view(run)});
   }
   if (req.method === 'POST' && req.url === '/api/teach') {
    const {id,item,slot}=await readJSON(req), run=runs.get(id);
    if (!run) throw Error('Run expired. Reload your save.');
    const notice=require('./local-tms.cjs').teach(run,item,slot);
    persist(run);return respond(200,{...runResponse(run),...progression.view(run),tmNotice:notice});
   }
			if (req.method === 'POST' && ['/api/pickup', '/api/equip'].includes(req.url)) {
				const { id, item } = await readJSON(req), run = runs.get(id);
				if (!run) throw new Error('Run expired. Start a new run.');
    const result = req.url === '/api/pickup' ? pickup(run) : equip(run, item); persist(run);
    return respond(200, result);
			}
			if (req.method === 'POST' && req.url === '/api/encounter') {
				const { id } = await readJSON(req), run = runs.get(id);
				if (!run || run.selected === null) throw new Error('Choose your starter first.');
				if (run.battleId) throw new Error('The rival encounter has already started.');
    if (progression.state(run).rivalWon || progression.state(run).lost) throw new Error('The lab rival encounter is finished.');
    const result = startEncounter(run); persist(run); return respond(200, result);
			}
			if (req.method === 'POST' && req.url === '/api/battle') {
				const { team, opponent, previous } = await readJSON(req);
				const battle = createBattle(team, opponent);
				if (battles.has(previous)) { battles.get(previous).destroy(); battles.delete(previous); }
				if (battles.size >= 50) {
					const oldest = battles.keys().next().value;
					battles.get(oldest).destroy(); battles.delete(oldest);
				}
				const id = randomUUID();
				battles.set(id, battle);
				return respond(200, { id, ...snapshot(battle) });
			}
			if (req.method === 'POST' && req.url === '/api/choice') {
				const { id, choice, item, target, move } = await readJSON(req);
				const battle = battles.get(id);
				if (!battle) throw new Error('Battle expired. Start a new battle.');
				if (battle.ended && !battle.pendingLearning?.length) throw new Error('This battle has ended.');
    if (battle.pendingLearning?.length && !/^learn [0-4]$/.test(choice)) throw new Error('Choose whether to learn the new move first.');
				if (/^learn [0-4]$/.test(choice)) learnMove(battle, Number(choice.slice(6)));
    else if (['testwin','run','catch'].includes(choice)) {
     applyChoice(battle,{choice});
    } else if (choice === 'bag') {
					if (battle.kaizo && !healingItem(item)) throw new Error('Only healing items can be used from the bag during battle.');
					chooseBag(battle, item, target, move);
				}
				else {
					if (typeof choice !== 'string' || !/^(move [1-4]|switch [1-6])$/.test(choice)) throw new Error('Invalid action.');
     if (choice.startsWith('move ') && battle.p1.activeRequest?.active) {
      const move = battle.p1.activeRequest.active[0].moves[Number(choice.slice(5))-1];
      const reason = move && moveRestriction(battle,battle.p1.active[0],move.id);
      if (reason) throw new Error(reason);
     }
					if (!battle.choose('p1', choice)) throw new Error(battle.p1.choice.error || 'That action is unavailable.');
				}
				advanceBot(battle);
    const result = { id, ...snapshot(battle) };
    if (battle.kaizo) {
     journals.get(id).actions.push({ choice, item, target, move });
     if (battle.ended && !battle.pendingLearning?.length) progression.finish(battle.run, battle, battle.mapTrainerId);
     persist(battle.run);
    }
    return respond(200, result);
			}
   if (req.method === 'GET' && req.url === '/map.png') {
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
    return res.end(fs.readFileSync(path.join(__dirname, '../kaizo-map-game/src/assets/FullKanto.png')));
   }
			const files = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
			const file = req.method === 'GET' && files[req.url];
			// Only known sprite directories and plain species IDs are exposed.
			if (req.method === 'GET' && ['/effects/substitute.png', '/effects/substitute-back.png', '/effects/spikes.png'].includes(req.url)) {
				res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
				return res.end(fs.readFileSync(path.join(webRoot, req.url.slice(1))));
			}
			if (req.method === 'GET' && /^\/sprites\/gen3(?:-back)?(?:-shiny)?\/[a-z0-9]+\.png$/.test(req.url)) {
				const spritePath = path.join(webRoot, req.url.slice(1));
				if (!fs.existsSync(spritePath)) return respond(404, { error: 'Sprite not found.' });
				res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
				return res.end(fs.readFileSync(spritePath));
			}
			if (!file) return respond(404, { error: 'Not found.' });
			res.writeHead(200, {
				'Content-Type': `${file[1]}; charset=utf-8`,
				'Content-Security-Policy': "default-src 'self'; connect-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
				'Cache-Control': 'no-store',
			});
			res.end(fs.readFileSync(path.join(webRoot, file[0])));
		} catch (error) {
			respond(400, { error: error.message });
		}
	});
	server.on('close', () => { for (const battle of battles.values()) battle.destroy(); battles.clear(); runs.clear(); });
	return server;
}

function startLocalServer(port = Number(process.env.LOCAL_BATTLE_PORT || 8080)) {
	const server = createServer();
	server.on('error', error => { console.error(error.message); process.exitCode = 1; });
	server.listen(port, '127.0.0.1', () => console.log(`Local Gen III battles: http://127.0.0.1:${server.address().port}\nKeep this window open.`));
	return server;
}

if (require.main === module) startLocalServer();

module.exports = { startLocalServer, createServer, createBattle, createKaizoBattle, snapshot, botChoice, advanceBot, BOT_TEAM };
