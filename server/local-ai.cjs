'use strict';
// FireRed's original score scripts, executed against the local singles state.
// The imported instructions preserve branch thresholds and score adjustments.
const data=require('./local-data/firered-ai.json');
const C=data.constants, norm=s=>(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases={T6:'RIVAL_ROUTE22_EARLY_SQUIRTLE',T7:'RIVAL_ROUTE22_LATE_SQUIRTLE',T29:'RIVAL_CERULEAN_SQUIRTLE',T79:'RIVAL_SS_ANNE_SQUIRTLE',T133:'RIVAL_POKEMON_TOWER_SQUIRTLE',T268:'RIVAL_SILPH_SQUIRTLE',T132:'BOSS_GIOVANNI',T278:'BOSS_GIOVANNI_2',T345:'LEADER_GIOVANNI',T235:'SCIENTIST_BRAYDON',T300:'LEADER_LT_SURGE',
 'league-indigo':'ELITE_FOUR_LORELEI','league-bruno':'ELITE_FOUR_BRUNO','league-agatha':'ELITE_FOUR_AGATHA','league-lance':'ELITE_FOUR_LANCE','league-champion':'CHAMPION_FIRST_SQUIRTLE'};
function trainerProfile(t) {
 let id=t.constant || (aliases[t.id] && `TRAINER_${aliases[t.id]}`);
 if (!id) {
  const name=norm(t.name),last=norm(t.name.split(' ').at(-1));
  const candidates=Object.entries(data.trainers).filter(([id,v])=>norm(id.slice(8)).replace(/\d+$/,'')===name || norm(v.name)===last);
  if (!candidates.length || new Set(candidates.map(([,v])=>v.flags)).size!==1) throw Error(`Ambiguous/missing FireRed AI: ${t.id} ${t.name}`);
  id=candidates[0][0];
 }
 if (!data.trainers[id]) throw Error(`Missing FireRed trainer ${id}`);
 const flags=['victory1','victory3'].includes(t.zone)?7:t.zone==='victory2'?1:data.trainers[id].flags;
 return {sourceTrainer:id,flags};
}
const status1=p=>({slp:Math.max(1,p.statusState.time||1),psn:C.STATUS1_POISON,brn:C.STATUS1_BURN,frz:C.STATUS1_FREEZE,par:C.STATUS1_PARALYSIS,tox:C.STATUS1_TOXIC_POISON}[p.status]||0);
const v2={confusion:'CONFUSION',focusenergy:'FOCUS_ENERGY',substitute:'SUBSTITUTE',curse:'CURSED',nightmare:'NIGHTMARE',attract:'INFATUATION',foresight:'FORESIGHT',defensecurl:'DEFENSE_CURL',torment:'TORMENT',bide:'BIDE',uproar:'UPROAR',lockedmove:'MULTIPLETURNS',partiallytrapped:'WRAPPED',trapped:'ESCAPE_PREVENTION',mustrecharge:'RECHARGE'};
const v3={leechseed:'LEECHSEED',yawn:'YAWN',perishsong:'PERISH_SONG',ingrain:'ROOTED',charge:'CHARGED_UP',mudsport:'MUDSPORT',watersport:'WATERSPORT',flashfire:'FLASH_FIRE'};
function flags(p,which) {
 let result=0;
 for(const [v,k] of Object.entries(which===2?v2:v3)) if(p.volatiles[v]) result|=C[`STATUS${which}_${k}`]||0;
 if(which===3) {
  if(p.volatiles.fly||p.volatiles.bounce) result|=C.STATUS3_ON_AIR;
  if(p.volatiles.dig) result|=C.STATUS3_UNDERGROUND;
  if(p.volatiles.dive) result|=C.STATUS3_UNDERWATER;
 }
 return result;
}
function sideFlags(p) {
 let result=0;
 for(const [v,k] of Object.entries({reflect:'REFLECT',lightscreen:'LIGHTSCREEN',mist:'MIST',safeguard:'SAFEGUARD',spikes:'SPIKES',futuremove:'FUTUREATTACK'})) if(p.side.sideConditions[v]) result|=C[`SIDE_STATUS_${k}`]||0;
 return result;
}
const statKeys={1:'atk',2:'def',3:'spe',4:'spa',5:'spd',6:'accuracy',7:'evasion'};
const typeNumber=type=>C[`TYPE_${type==='???'?'MYSTERY':type.toUpperCase()}`];
const discouraged=new Set(['EXPLOSION','DREAM_EATER','RAZOR_WIND','SKY_ATTACK','RECHARGE','SKULL_BASH','SOLAR_BEAM','SPIT_UP','FOCUS_PUNCH','SUPERPOWER','ERUPTION','OVERHEAT'].map(e=>C[`EFFECT_${e}`]));
const boosts={blackbelt:'Fighting',blackglasses:'Dark',charcoal:'Fire',dragonfang:'Dragon',hardstone:'Rock',magnet:'Electric',miracleseed:'Grass',mysticwater:'Water',nevermeltice:'Ice',poisonbarb:'Poison',sharpbeak:'Flying',silkscarf:'Normal',silverpowder:'Bug',softsand:'Ground',spelltag:'Ghost',twistedspoon:'Psychic',metalcoat:'Steel',seaincense:'Water'};
function modifiedStat(p,key,type,target,explosion=false) {
 let n=p.storedStats[key], item=p.ignoringItem()?'':p.item;
 if(key==='atk'&&p.hasAbility(['hugepower','purepower'])) n*=2;
 if(['atk','spa'].includes(key)&&boosts[item]===type) n=Math.floor(n*(item==='seaincense'?105:110)/100);
 if(key==='atk') {
  if(item==='choiceband') n=Math.floor(n*1.5);
  if(item==='thickclub'&&['cubone','marowak'].includes(p.baseSpecies.id)) n*=2;
  if(p.hasAbility('hustle') || p.hasAbility('guts')&&p.status) n=Math.floor(n*1.5);
 }
 if(key==='spa') {
  if(item==='lightball'&&p.baseSpecies.id==='pikachu'||item==='deepseatooth'&&p.baseSpecies.id==='clamperl') n*=2;
  if(target.hasAbility('thickfat')&&['Fire','Ice'].includes(type)) n=Math.floor(n/2);
  if(p.hasAbility('plus')&&p.battle.getAllPokemon().some(m=>m.hp&&m.hasAbility('minus'))||p.hasAbility('minus')&&p.battle.getAllPokemon().some(m=>m.hp&&m.hasAbility('plus'))) n=Math.floor(n*1.5);
 }
 if(item==='souldew'&&['latias','latios'].includes(p.baseSpecies.id)&&['spa','spd'].includes(key)) n=Math.floor(n*1.5);
 if(key==='spd'&&item==='deepseascale'&&p.baseSpecies.id==='clamperl') n*=2;
 if(key==='def') {
  if(item==='metalpowder'&&p.baseSpecies.id==='ditto') n*=2;
  if(p.hasAbility('marvelscale')&&p.status) n=Math.floor(n*1.5);
 }
 if(key==='def'&&explosion) n=Math.max(1,Math.floor(n/2));
 const stage=p.boosts[key]||0;
 return Math.max(1,Math.floor(n*(stage>=0?(2+stage)/2:2/(2-stage))));
}
function effectiveness(b,user,target,move) {
 if(move.id==='struggle') return 1;
 if(!b.dex.getImmunity(move.type,target.getTypes())||target.hasAbility('levitate')&&move.type==='Ground') return 0;
 return 2**b.dex.getEffectiveness(move.type,target.getTypes());
}
// FireRed AI uses the move table's base power/type, not the dynamic move's
// actual damage callback (notably Hidden Power, Return and fixed-damage moves).
function damageEstimate(b,user,target,move,roll=100) {
 const physical=move.category==='Physical';
 let power=data.moves[move.num]?.power||0,atk=modifiedStat(user,physical?'atk':'spa',move.type,target),def=modifiedStat(target,physical?'def':'spd',move.type,user,!!move.selfdestruct);
 if(user.hp<=Math.floor(user.maxhp/3)&&({Grass:'overgrow',Fire:'blaze',Water:'torrent',Bug:'swarm'})[move.type]===user.ability) power=Math.floor(power*1.5);
 if(b.getAllPokemon().some(p=>p.volatiles.mudsport)&&move.type==='Electric'||b.getAllPokemon().some(p=>p.volatiles.watersport)&&move.type==='Fire') power=Math.floor(power/2);
 let damage=Math.floor(Math.floor((Math.floor(2*user.level/5)+2)*power*atk/def)/50);
 if(physical&&user.status==='brn'&&!user.hasAbility('guts')) damage=Math.floor(damage/2);
 if(target.side.sideConditions[physical?'reflect':'lightscreen']) damage=Math.floor(damage/2);
 if(physical) damage=Math.max(1,damage);
 if(!physical) {
  const weather=b.field.effectiveWeather();
  if(weather==='raindance'&&move.type==='Fire'||weather==='sunnyday'&&move.type==='Water') damage=Math.floor(damage/2);
  if(weather==='raindance'&&move.type==='Water'||weather==='sunnyday'&&move.type==='Fire') damage=Math.floor(damage*1.5);
  if(user.volatiles.flashfire&&move.type==='Fire') damage=Math.floor(damage*1.5);
  if(move.id==='solarbeam'&&['raindance','sandstorm','hail'].includes(weather)) damage=Math.floor(damage/2);
 }
 damage+=2;
 if(user.volatiles.charge&&move.type==='Electric') damage*=2;
 if(user.volatiles.helpinghand) damage=Math.floor(damage*1.5);
 if(user.hasType(move.type)&&move.id!=='struggle') damage=Math.floor(damage*1.5);
 damage=Math.floor(damage*effectiveness(b,user,target,move));
 return Math.floor(damage*roll/100);
}
function history(b) {
 const h=b.fireRedHistory ||= {offset:0,moves:new Map(),abilities:new Map(),items:new Map()};
 for(const line of b.log.slice(h.offset)) {
  const [,event,actor,value]=line.split('|');
  if(!actor?.startsWith('p1')) continue;
  const p=b.p1.pokemon.find(p=>`p1a: ${p.name}`===actor);if(!p)continue;
  if(event==='move') {const seen=h.moves.get(p)||new Set();seen.add(b.dex.moves.get(value).num);h.moves.set(p,seen);}
  if(event==='-ability') h.abilities.set(p,b.dex.abilities.get(value).num);
  if(event==='-activate'&&value?.startsWith('ability: ')) h.abilities.set(p,b.dex.abilities.get(value.slice(9)).num);
  if(event==='-item'||event==='-enditem') h.items.set(p,data.items[norm(value)]||0);
 }
 h.offset=b.log.length;return h;
}
function scoreMoves(b,aiFlags=b.aiProfile?.flags??7) {
 const user=b.p2.active[0],target=b.p1.active[0],request=b.p2.activeRequest;
 if(!request?.active) return [];
 const entries=request.active[0].moves;
 const rolls=Array.from({length:4},()=>100-b.random(16));
 const h=history(b),moves=entries.map(e=>b.dex.moves.get(e.id)),scores=entries.map(e=>e.disabled||e.pp===0?0:100);
 const mon=side=>side===C.AI_USER?user:target;
 const knownMoves=side=>side===C.AI_USER?user.moveSlots.map(m=>b.dex.moves.get(m.id).num):[...(h.moves.get(target)||[])];
 const arrayAt=index=>{const values=[];for(let i=index;i<data.code.length&&data.code[i][0].startsWith('.');i++){for(const n of data.code[i][1]){if(n===-1||n===255||n===65535)return values;values.push(n);}}return values;};
 let result=0;
 for(let flag=0;flag<data.roots.length;flag++) if(aiFlags&(1<<flag)) for(let index=0;index<entries.length;index++) {
  if(entries[index].disabled||entries[index].pp===0) continue;
  const move=moves[index],meta=data.moves[move.num]||data.moves[0];
  let pc=data.roots[flag],steps=0,done=false;
  while(!done) {
   if(++steps>3000) throw Error('FireRed AI script exceeded instruction limit');
   const [op,a]=data.code[pc++],p=mon(a[0]);let condition;
   switch(op) {
   case 'end': done=true;break;
   case 'goto': pc=a[0];break;
   case 'score': scores[index]=Math.max(0,scores[index]+a[0]);break;
   case 'if_random_less_than': condition=b.random(256)<a[0];break;
   case 'if_equal':case 'if_equal_': condition=result===a[0];break;
   case 'if_not_equal': condition=result!==a[0];break;
   case 'if_less_than': condition=result<a[0];break;
   case 'if_more_than': condition=result>a[0];break;
   case 'if_hp_less_than': condition=Math.floor(p.hp*100/p.maxhp)<a[1];break;
   case 'if_hp_more_than': condition=Math.floor(p.hp*100/p.maxhp)>a[1];break;
   case 'if_hp_equal': condition=Math.floor(p.hp*100/p.maxhp)===a[1];break;
   case 'if_hp_not_equal': condition=Math.floor(p.hp*100/p.maxhp)!==a[1];break;
   case 'if_status': condition=!!(status1(p)&a[1]);break;
   case 'if_not_status': condition=!(status1(p)&a[1]);break;
   case 'if_status2':condition=!!(flags(p,2)&a[1]);break;
   case 'if_not_status2':condition=!(flags(p,2)&a[1]);break;
   case 'if_status3':condition=!!(flags(p,3)&a[1]);break;
   case 'if_not_status3':condition=!(flags(p,3)&a[1]);break;
   case 'if_side_affecting':condition=!!(sideFlags(p)&a[1]);break;
   case 'if_move': condition=move.num===a[0];break;
   case 'if_effect':condition=meta.effect===a[0];break;
   case 'if_not_effect':condition=meta.effect!==a[0];break;
   case 'get_considered_move_effect':result=meta.effect;break;
   case 'get_curr_move_type':result=meta.type;break;
   case 'get_target_type1':result=typeNumber(target.getTypes()[0]);break;
   case 'get_target_type2':result=typeNumber(target.getTypes()[1]||target.getTypes()[0]);break;
   case 'get_user_type1':result=typeNumber(user.getTypes()[0]);break;
   case 'get_user_type2':result=typeNumber(user.getTypes()[1]||user.getTypes()[0]);break;
   case 'get_ability': {
    if(p===user) result=b.dex.abilities.get(user.ability).num;
    else if(h.abilities.has(p)) result=h.abilities.get(p);
    else if(p.hasAbility(['shadowtag','magnetpull','arenatrap'])) result=b.dex.abilities.get(p.ability).num;
    else {const abilities=Object.values(p.baseSpecies.abilities);result=b.dex.abilities.get(abilities[abilities.length>1?(b.random(2)?0:1):0]).num;}
    break;
   }
   case 'count_alive_pokemon':result=p.side.pokemon.filter(m=>m.hp&&!m.isActive).length;break;
   case 'if_type_effectiveness': {
    let n=40*effectiveness(b,user,target,move);
    if(user.hasType(move.type)&&move.id!=='struggle') n=Math.floor(n*1.5);
    n=({120:80,240:160,30:20,15:10})[n]??n;
    condition=(n&255)===a[0];break;
   }
   case 'get_how_powerful_move_is': {
    if(meta.power<=1||discouraged.has(meta.effect)) result=0;
    else {const power=damageEstimate(b,user,target,move,rolls[index]);result=moves.some((m,i)=>entries[i].pp!==0&&!discouraged.has(data.moves[m.num]?.effect)&&(data.moves[m.num]?.power||0)>1&&damageEstimate(b,user,target,m,rolls[i])>power)?1:2;}
    break;
   }
   case 'if_stat_level_less_than': condition=(p.boosts[statKeys[a[1]]]||0)+6<a[2];break;
   case 'if_stat_level_more_than': condition=(p.boosts[statKeys[a[1]]]||0)+6>a[2];break;
   case 'if_stat_level_equal': condition=(p.boosts[statKeys[a[1]]]||0)+6===a[2];break;
   case 'if_level_cond':condition=a[0]===0?user.level>target.level:a[0]===1?user.level<target.level:user.level===target.level;break;
   case 'get_weather': {const weather=b.field.effectiveWeather();if(weather) result={sunnyday:0,raindance:1,sandstorm:2,hail:3}[weather];break;}
   case 'get_gender':result={M:0,F:254,N:255}[p.gender];break;
   case 'is_first_turn_for':result=p.activeTurns<=1?1:0;break;
   case 'get_stockpile_count':result=p.volatiles.stockpile?.layers||0;break;
   case 'get_protect_count':result=p.volatiles.stall?.counter?Math.log2(p.volatiles.stall.counter):0;break;
   case 'get_turn_count':result=Math.max(0,b.turn-1);break;
   case 'get_last_used_move':result=b.dex.moves.get(p.lastMove?.id||'').num||0;break;
   case 'get_move_power_from_result':result=data.moves[result]?.power||0;break;
   case 'get_move_type_from_result':result=data.moves[result]?.type||0;break;
   case 'get_move_effect_from_result':result=data.moves[result]?.effect||0;break;
   case 'if_in_bytes':case 'if_in_hwords':condition=arrayAt(a[0]).includes(result);break;
   case 'if_not_in_bytes':case 'if_not_in_hwords':condition=!arrayAt(a[0]).includes(result);break;
   case 'if_has_move_with_effect':condition=knownMoves(a[0]).some(m=>data.moves[m]?.effect===a[1]);break;
   case 'if_doesnt_have_move_with_effect':condition=!knownMoves(a[0]).some(m=>data.moves[m]?.effect===a[1]);break;
   case 'if_user_has_no_attacking_moves':condition=user.moveSlots.every(m=>!(data.moves[b.dex.moves.get(m.id).num]?.power));break;
   case 'if_any_move_disabled':condition=!!p.volatiles.disable;break;
   case 'if_any_move_encored':condition=!!p.volatiles.encore;break;
   case 'if_target_faster':case 'if_user_faster': {
    const us=user.getStat('spe'),ts=target.getStat('spe'),first=us===ts?b.random(2):us>ts?0:1;
    condition=first===(op==='if_user_faster'?0:1);break;
   }
   case 'if_not_double_battle':condition=true;result=0;break;
   case 'if_target_not_taunted':condition=!target.volatiles.taunt;break;
   case 'if_status_in_party':condition=p.side.pokemon.some(m=>m.hp&&status1(m)===a[1]);break;
   case 'get_hold_effect':result=p===user?(data.items[user.item]||0):(h.items.get(p)||0);break;
   case 'get_used_held_item':result=(b.dex.items.get(p.lastItem).num||0)&255;break;
   case 'if_can_faint':condition=meta.power>=2&&target.hp<=Math.max(1,damageEstimate(b,user,target,move,rolls[index]));break;
   case 'flee':case 'watch':done=true;break;
   case 'if_random_safari_flee':condition=false;break;
   default:throw Error(`Unimplemented FireRed AI instruction: ${op}`);
   }
   if(condition) pc=a[a.length-1];
  }
 }
 return scores.map((score,index)=>({index,score:entries[index].disabled||entries[index].pp===0?-Infinity:score}));
}
function chooseMove(b) {
 const scores=scoreMoves(b),best=Math.max(...scores.map(m=>m.score));
 const candidates=scores.filter(m=>m.score===best);
 // Preserve FireRed's original duplicate-best-slot tie behavior: when a new
 // maximum is discovered after slot zero, that slot is inserted twice.
 let bestSoFar=scores[0]?.score;
 const tied=[scores[0]];
 for(let i=1;i<scores.length;i++) {
  if(scores[i].score>bestSoFar){bestSoFar=scores[i].score;tied.length=0;tied.push(scores[i]);}
  if(scores[i].score===bestSoFar)tied.push(scores[i]);
 }
 return `move ${(tied.length?tied[b.random(tied.length)]:candidates[0]).index+1}`;
}
module.exports={trainerProfile,scoreMoves,chooseMove,damageEstimate};
