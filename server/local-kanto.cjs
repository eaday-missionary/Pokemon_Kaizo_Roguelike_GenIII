'use strict';
// Atlas rectangles use original 7700 x 6400 coordinates. Marker IDs are never renumbered.
module.exports = function extend({ zones, ts, its, links, trainers, items, groups, trainerId, itemId, overrides }) {
 const add = (id,name,area,rect,kind) => zones[id] = {name,area,rect,...(kind?{kind}:{})};
 const defs = [
 ['pallet','Pallet Town','pallet',[960,4140,540,540]],
 ['route22','Route 22','route22',[0,2990,960,460]],
 ['route23','Route 23 · Badge Gates','route23',[0,100,390,2900]],
 ['cerulean','Cerulean City','cerulean',[4260,760,660,440]],
 ['route24','Route 24 · Nugget Bridge','route24',[4300,0,490,760]],
 ['route25','Route 25 · Bill’s House','route25',[4790,0,1170,220]],
 ['route5','Route 5','route5',[4380,1200,410,730]],
 ['underground56','Underground Path · Routes 5–6','underground56',[4940,1930,200,1380]],
 ['route6','Route 6','route6',[4380,2520,410,690]],
 ['vermilion','Vermilion City','vermilion',[4230,3210,770,800]],
 ['route11','Route 11','route11',[5140,3340,1000,400]],
 ['anne1','S.S. Anne · Main Floor','anne',[4990,4040,480,290],'dungeon'],
 ['anneLower','S.S. Anne · Lower Floor','anne',[5470,4030,440,300],'dungeon'],
 ['anneUpper','S.S. Anne · Upper Floor','anne',[4990,3680,570,270],'dungeon'],
 ['anneDeck','S.S. Anne · Deck','anne',[4580,3900,410,220],'dungeon'],
 ['anneKitchen','S.S. Anne · Kitchen','anne',[4720,4130,270,260],'dungeon'],
 ['ceruleanGym','Cerulean Gym','ceruleanGym',[4850,480,300,320],'gym'],
 ['route9','Route 9','route9',[5000,790,1150,400]],
 ['vermilionGym','Vermilion Gym','vermilionGym',[4320,3620,220,330],'gym'],
 ['route10north','Route 10 · North','route10north',[6140,1030,410,630]],
 ['rock1','Rock Tunnel · 1F','rock',[6020,100,780,700],'dungeon'],
 ['rockB1','Rock Tunnel · B1F','rock',[6800,100,840,700],'dungeon'],
 ['route10south','Route 10 · South','route10south',[6140,1660,410,350]],
 ['lavender','Lavender Town','lavender',[6140,2010,410,400]],
 ['route8','Route 8','route8',[5140,2090,1000,320]],
 ['underground78','Underground Path · Routes 7–8','underground78',[2940,1810,1290,110]],
 ['route7','Route 7','route7',[3840,2090,450,320]],
 ['celadon','Celadon City','celadon',[2940,1930,1050,590]],
 ['celadonGym','Celadon Gym','celadonGym',[2690,2320,300,240],'gym'],
 ['rocket1','Rocket Hideout · B1F','rocket',[2480,2580,460,550],'dungeon'],
 ['rocket2','Rocket Hideout · B2F','rocket',[2480,3130,500,350],'dungeon'],
 ['rocket3','Rocket Hideout · B3F','rocket',[2980,2580,440,430],'dungeon'],
 ['rocket4','Rocket Hideout · B4F','rocket',[2980,3010,450,470],'dungeon'],
 ['route12','Route 12','route12',[6140,2410,410,1930]],
 ['route13','Route 13','route13',[5350,4340,1200,270]],
 ['route14','Route 14','route14',[5040,4340,310,900]],
 ['route15','Route 15','route15',[3940,4990,1100,300]],
 ['fuchsia','Fuchsia City','fuchsia',[3100,4800,840,800]],
 ['safariEntry','Safari Zone · Center','safari',[5800,5510,920,600],'dungeon'],
 ['safariEast','Safari Zone · East','safari',[6720,5330,980,780],'dungeon'],
 ['safariNorth','Safari Zone · North','safari',[5800,4800,920,710],'dungeon'],
 ['safariWest','Safari Zone · West','safari',[5040,5320,760,600],'dungeon'],
 ['route16','Route 16','route16',[2100,2080,840,440]],
 ['route17','Route 17 · Cycling Road','route17',[2100,2520,420,2550]],
 ['route18','Route 18','route18',[2100,5070,1000,230]],
 ['fuchsiaGym','Fuchsia Gym','fuchsiaGym',[2860,5160,260,300],'gym'],
 ['power','Power Plant','power',[5320,1250,820,660],'dungeon'],
 ['route19','Route 19','route19',[3270,5540,400,860]],
 ['route20east','Route 20 · East','route20east',[2400,6110,870,290]],
 ['route20west','Route 20 · West','route20west',[1340,6110,1060,290]],
 ['sea1','Seafoam Islands · 1F','seafoam',[3670,5610,600,420],'dungeon'],
 ['seaB1','Seafoam Islands · B1F','seafoam',[4270,5610,620,420],'dungeon'],
 ['seaB2','Seafoam Islands · B2F','seafoam',[3670,6030,600,370],'dungeon'],
 ['seaB3','Seafoam Islands · B3F','seafoam',[4270,6030,620,370],'dungeon'],
 ['seaB4','Seafoam Islands · B4F','seafoam',[4890,6030,610,370],'dungeon'],
 ['route21','Route 21','route21',[960,4680,400,1400]],
 ['cinnabar','Cinnabar Island','cinnabar',[960,6080,380,320]],
 ['mansion1','Pokémon Mansion · 1F','mansion',[1360,5530,640,550],'dungeon'],
 ['mansion2','Pokémon Mansion · 2F','mansion',[1360,4890,640,640],'dungeon'],
 ['mansion3','Pokémon Mansion · 3F','mansion',[2000,5530,610,550],'dungeon'],
 ['mansionB1','Pokémon Mansion · B1F','mansion',[2610,5530,650,550],'dungeon'],
 ['saffron','Saffron City','saffron',[4290,1930,650,590]],
 ['dojo','Fighting Dojo','dojo',[4900,1940,270,250],'gym'],
 ['saffronGym','Saffron Gym','saffronGym',[4770,1480,480,410],'gym'],
 ['cinnabarGym','Cinnabar Gym','cinnabarGym',[480,5960,470,420],'gym'],
 ['viridianGym','Viridian Gym','viridianGym',[1400,2720,310,420],'gym'],
 ['victory1','Victory Road · 1F','victory',[390,380,400,390],'dungeon'],
 ['victory2','Victory Road · 2F','victory',[790,170,800,390],'dungeon'],
 ['victory3','Victory Road · 3F','victory',[790,560,760,390],'dungeon'],
 ['leagueApproach','Route 23 - League approach','leagueApproach',[200,0,190,1000]],
 ['indigo','Indigo Plateau · Lorelei','league',[0,0,390,400]],
 ['bruno','Elite Four · Bruno','league',[0,0,390,400]],
 ['agatha','Elite Four · Agatha','league',[0,0,390,400]],
 ['lance','Elite Four · Lance','league',[0,0,390,400]],
 ['champion','Champion · Final Rival','league',[0,0,390,400]],
 ];
 for(const args of defs) add(...args);
 zones.route4.name='Route 4'; zones.gym.kind='gym';
 for(const z of Object.values(zones)) if(z.area==='moon') z.kind='dungeon';
 for(let f=2;f<=11;f++) {
  const rect=f<=7?[f%2===0?3020:3620,4400-Math.floor((f-2)/2)*350,600,350]:[3620,{8:3400,9:3080,10:2750,11:2440}[f],600,f===8?300:330];
  add(`silph${f}`,`Silph Co. - ${f}F`,'silph',rect,'dungeon');
 }
 for(let f=2;f<=7;f++) add(`tower${f}`,`Pokémon Tower · ${f}F`,'tower',[6550,2700-(f-2)*310,380,310],'dungeon');
 const range = (id,lo,hi) => +id.slice(1)>=lo && +id.slice(1)<=hi;
 const tranges = [[6,7,'route22'],[28,28,'route4'],[29,29,'cerulean'],[30,36,'route24'],[37,45,'route25'],[46,46,'cerulean'],[47,52,'route6'],[53,62,'route11'],[63,66,'anne1'],[67,72,'anneLower'],[73,74,'anneDeck'],[75,79,'anneUpper'],[80,88,'route9'],[89,89,'route10north'],[90,96,'rock1'],[97,104,'rockB1'],[105,108,'route10south'],[109,120,'route8'],[121,125,'rocket1'],[126,126,'rocket2'],[127,128,'rocket3'],[129,132,'rocket4'],[133,133,'tower2'],[134,136,'tower3'],[137,139,'tower4'],[140,143,'tower5'],[144,146,'tower6'],[147,149,'tower7'],[150,157,'route12'],[158,167,'route13'],[168,178,'route14'],[179,189,'route15'],[190,192,'route18'],[193,199,'route16'],[200,209,'route17'],[210,210,'route10north'],[211,221,'route19'],[222,224,'route20east'],[225,225,'route20west'],[226,226,'route20east'],[227,231,'route20west'],[232,233,'mansion1'],[234,234,'mansion2'],[235,236,'mansion3'],[237,238,'mansionB1'],[239,247,'route21'],[248,251,'silph2'],[252,253,'silph3'],[254,256,'silph4'],[257,260,'silph5'],[261,263,'silph6'],[264,268,'silph7'],[269,271,'silph8'],[272,274,'silph9'],[275,276,'silph10'],[277,279,'silph11'],[280,281,'victory1'],[282,286,'victory2'],[287,291,'victory3'],[294,296,'ceruleanGym'],[297,300,'vermilionGym'],[301,308,'celadonGym'],[309,315,'fuchsiaGym'],[316,323,'saffronGym'],[324,328,'dojo'],[329,336,'cinnabarGym'],[337,345,'viridianGym']];
 const iranges = [[31,33,'route4'],[34,34,'cerulean'],[35,36,'route24'],[37,41,'route25'],[42,48,'underground56'],[49,50,'route6'],[51,51,'vermilion'],[52,55,'route11'],[56,56,'anne1'],[57,60,'anneKitchen'],[61,64,'anneLower'],[65,66,'anneUpper'],[67,71,'route9'],[72,74,'route10north'],[75,77,'rock1'],[78,79,'rockB1'],[80,80,'route10south'],[81,83,'route8'],[84,90,'underground78'],[91,93,'celadon'],[94,96,'rocket1'],[97,100,'rocket2'],[101,104,'rocket3'],[105,109,'rocket4'],[110,110,'tower3'],[111,113,'tower4'],[114,116,'tower5'],[117,118,'tower6'],[119,122,'route12'],[123,123,'route13'],[124,125,'route14'],[126,126,'route15'],[127,127,'fuchsia'],[128,129,'safariEntry'],[130,133,'safariEast'],[134,136,'safariNorth'],[137,141,'safariWest'],[142,142,'route17'],[143,146,'route17'],[147,147,'route10north'],[148,154,'power'],[155,155,'sea1'],[156,157,'seaB1'],[158,158,'seaB2'],[159,159,'seaB3'],[160,161,'seaB4'],[162,162,'route20west'],[163,166,'mansion1'],[167,169,'mansion2'],[170,172,'mansion3'],[173,177,'mansionB1'],[178,178,'route21'],[179,179,'silph2'],[180,181,'silph3'],[182,186,'silph4'],[187,191,'silph5'],[192,194,'silph6'],[195,197,'silph7'],[198,199,'silph8'],[200,201,'silph9'],[202,205,'silph10'],[206,207,'silph11'],[208,208,'saffron'],[209,213,'route23'],[214,216,'leagueApproach'],[217,220,'victory1'],[221,224,'victory2'],[225,226,'victory3']];
 for(const t of trainers) { const id=trainerId(t); if(ts.some(m=>m.id===id)) continue; const r=tranges.find(([a,b])=>range(id,a,b)); if(!r) throw Error(`Unplaced trainer ${id}`); ts.push({...t,id,zone:r[2],effectiveLevels:t.pokemonLevels,policy:overrides.trainers[id]||{mandatory:false,blockedItems:[],blockedTrainers:[],blockedConnections:[]},verification:'atlas'}); }
 for(const i of items) {const id=itemId(i); if(its.some(m=>m.id===id)) continue; const r=iranges.find(([a,b])=>range(id,a,b)); if(!r) throw Error(`Unplaced item ${id}`); its.push({...i,id,zone:r[2]});}
 // Fit each viewport to its assigned markers, retaining the atlas's floor boundaries.
 for(const m of [...ts,...its]) {const r=zones[m.zone].rect; const right=Math.max(r[0]+r[2],m.x+30),bottom=Math.max(r[1]+r[3],m.y+30); r[0]=Math.min(r[0],m.x-30);r[1]=Math.min(r[1],m.y-30);r[2]=right-r[0];r[3]=bottom-r[1];}
 const pairs = {
 'Vertical Underground Pass':[['route5','underground56'],['underground56','route6']],
 'S.S. Anne':[['vermilion','anne1'],['anne1','anneUpper'],['anne1','anneKitchen'],['anne1','anneLower'],['anneUpper','anneDeck']],
 'Rock Tunnel':[['route10north','rock1'],['rock1','rockB1'],['rockB1','rock1'],['rock1','rockB1'],['rockB1','rock1'],['rock1','route10south']],
 'Horizontal Underground Pass':[['route8','underground78'],['underground78','route7']],
 'Rocket Hideout':[['celadon','rocket1'],['rocket1','rocket2'],['rocket2','rocket3'],['rocket3','rocket4'],['rocket2','rocket1']],
 'Pokemon Tower':[['lavender','tower2']],
 'Safari Zone':[['fuchsia','safariEntry'],['safariEntry','safariEast'],['safariEast','safariNorth'],['safariNorth','safariEntry'],['safariNorth','safariWest'],['safariNorth','safariWest'],['safariWest','safariEntry']],
 'Power Plant':[['route10north','power']],
 'Seafoam Islands':[['route20west','sea1'],...Array.from({length:3},()=>['sea1','seaB1']),...Array.from({length:5},()=>['seaB1','seaB2']),...Array.from({length:3},()=>['seaB2','seaB3']),...Array.from({length:2},()=>['seaB3','seaB4']),['route20east','sea1']],
 'Victory Road':[['route23','victory1'],['victory1','victory2'],['victory2','victory3'],['victory3','victory2'],['victory3','victory2'],['victory2','victory3'],['victory3','victory2'],['victory2','leagueApproach']],
 'Pokemon Mansion':[['cinnabar','mansion1'],['mansion1','mansion2'],['mansion2','mansion3'],['mansion2','mansion3'],['mansion3','mansion2'],['mansion3','mansion1'],['mansion1','mansionB1']],
 'Cerulean Gym':[['cerulean','ceruleanGym']], 'Vermillion Gym':[['vermilion','vermilionGym']], 'Celadon Gym':[['celadon','celadonGym']], 'Fuschia Gym':[['fuchsia','fuchsiaGym']], 'Cinnabar Gym':[['cinnabar','cinnabarGym']], 'Fighting Dojo':[['saffron','dojo']], 'Viridian Gym':[['viridian','viridianGym']],
 };
 const inside=(p,r)=>p.x>=r[0]&&p.x<r[0]+r[2]&&p.y>=r[1]&&p.y<r[1]+r[3];
 function floor(p,ids) {const id=ids.find(id=>inside(p,zones[id].rect)); if(!id) throw Error(`Unplaced portal ${JSON.stringify(p)} in ${ids}`);return id;}
 for(const g of groups) for(const [i,p] of g.portals.entries()) {
  if(g.area==='Saffron Gym' && i!==0) continue;
  if(links.some(l=>l.id===`${g.area}:${i}:a`)) continue;
  let pair=pairs[g.area]?.[i];
  if(!pair) {
   let ids;
   if(g.area==='Saffron Gym') pair=i===0?['saffron','saffronGym']:['saffronGym','saffronGym'];
   else {if(g.area==='Seafoam Islands') ids=['route20east','route20west','sea1','seaB1','seaB2','seaB3','seaB4'];
    if(g.area==='Silph Co.') ids=['saffron',...Array.from({length:10},(_,n)=>`silph${n+2}`)];
    if(g.area==='Victory Road') ids=['route23','victory1','victory2','victory3','indigo'];
    if(!ids) throw Error(`Missing portal group ${g.area}:${i}`);
    pair=[floor(p.portal1,ids),floor(p.portal2,ids)];}
  }
  const [from,to]=pair;
  links.push({id:`${g.area}:${i}:a`,from,to,point:p.portal1,arrival:p.portal2,source:'atlas portal'}, {id:`${g.area}:${i}:b`,from:to,to:from,point:p.portal2,arrival:p.portal1,source:'atlas portal'});
 }
 function connect(a,b,required=[]) {links.push({id:`${a}-${b}`,from:a,to:b,required,source:'overworld connection'},{id:`${b}-${a}`,from:b,to:a,source:'overworld connection'});}
 for(const [a,b] of [['pallet','route1'],['viridian','route22'],['route4','cerulean'],['cerulean','route24'],['route24','route25'],['cerulean','route5'],['route6','vermilion'],['vermilion','route11'],['cerulean','route9'],['route9','route10north'],['route10south','lavender'],['lavender','route8'],['route7','celadon'],['lavender','route12'],['route12','route13'],['route13','route14'],['route14','route15'],['route15','fuchsia'],['celadon','route16'],['route16','route17'],['route17','route18'],['route18','fuchsia'],['fuchsia','route19'],['route19','route20east'],['route20west','cinnabar'],['pallet','route21'],['route21','cinnabar'],['route5','saffron'],['route6','saffron'],['route7','saffron'],['route8','saffron']]) connect(a,b);
 for(let f=2;f<7;f++) connect(`tower${f}`,`tower${f+1}`);
 // Atlas records warp tiles, but does not duplicate the ordinary Silph staircases.
 for(let f=2;f<11;f++) connect(`silph${f}`,`silph${f+1}`);
 const badges=['T293','T296','T300','T308','T315','T323','T336','T345'];
 connect('route22','route23');
 connect('leagueApproach','indigo');
 const league=[['indigo','Lorelei',[52,51,52,54,54]],['bruno','Bruno',[51,53,53,54,56]],['agatha','Agatha',[54,54,53,56,58]],['lance','Lance',[56,54,54,58,60]],['champion','Champion',[59,57,59,59,61,63]]];
 const preset=require('./local-randomizer.cjs').settings;
 for(const [index,[zone,name,levels]] of league.entries()) {
  const expanded=[...levels];
  // UPR inserts lowest-level copies immediately before the original last slot.
  for(let n=0;n<preset.bossExtraPokemon && expanded.length<6;n++) expanded.splice(expanded.length-1,0,Math.min(...levels));
  const effective=expanded.map(l=>Math.min(100,Math.round(l*(1+preset.trainerLevelModifier/100))));
  const id=`league-${zone}`;
  ts.push({id,name,zone,x:190,y:180,numPokemon:effective.length,pokemonLevels:effective,effectiveLevels:effective,policy:overrides.trainers[id]||{mandatory:false,blockedItems:[],blockedTrainers:[],blockedConnections:[]},verification:'FireRed first League parties + preset boss expansion/levels'});
  if(index<4) connect(zone,league[index+1][0]);
 }

 // Added encounter has no atlas marker; keep original atlas IDs untouched.
 const gruntId='celadon-rocket-grunt';
 ts.push({id:gruntId,name:'Team Rocket Grunt',zone:'celadon',mapOnly:true,
  constant:'TRAINER_TEAM_ROCKET_GRUNT',numPokemon:2,pokemonLevels:[30,30],effectiveLevels:[30,30],
  policy:overrides.trainers[gruntId]||{mandatory:false,blockedItems:[],blockedTrainers:[],blockedConnections:[]},
  verification:'Requested Celadon encounter: two randomized level-30 Pokemon'});

 // All trainer and connection requirements come from progression-overrides.json.
 // Include every clickable portal in its floor viewport, including door tiles
 // just outside the trainer/item bounds.
 for(const l of links.filter(l=>l.point)) {
  const r=zones[l.from].rect,right=Math.max(r[0]+r[2],l.point.x+30),bottom=Math.max(r[1]+r[3],l.point.y+30);
  r[0]=Math.min(r[0],l.point.x-30);r[1]=Math.min(r[1],l.point.y-30);r[2]=right-r[0];r[3]=bottom-r[1];
 }
 return {badges};

};
