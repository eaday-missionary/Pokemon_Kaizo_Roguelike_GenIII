# Map progression

Start `Start Local Battles.cmd`, choose a starter, and defeat the lab rival.
Continue to Route 1, then Viridian City, the Route 2 gate and Viridian Forest. Click trainers to battle, items to collect, and portals to
travel. The map uses the original atlas, trainers, items, and floor connections.
All Kanto areas through the Champion are enabled: 107 area/floor views, all 345 atlas trainers, 200 playable non-TM item markers (226 original item IDs retained in source data), all original portal pairs, and the five League fights.

Route 1, Route 2 (both sections), Route 22 and Viridian Forest have separate, repeatable optional wild encounters. Run and
Catch always succeed; Catch replaces the sole party member. Each area has three
randomized species, cycled in a fixed repeating order, with a random level of 5 or 8.
Cycle positions are saved per area; both Route 2 sections share one cycle. Every battle has a
`Win battle (test)` button. These controls are enabled for development testing.
Trainer parties retain the atlas's already boosted Kaizo levels and party sizes.

## Edit requirements

Edit `kaizo-map-game/data/progression-overrides.json`. Settings apply directly;
there is no review status. Preserve the existing trainer keys and names.

```json
"T1": {
  "name": "Bug Catcher Rick",
  "mandatory": true,
  "blockedItems": ["I2"],
  "blockedTrainers": [],
  "blockedConnections": ["Viridian Forest:1:a"]
}
```

- `mandatory: true` requires that trainer before leaving its area.
- `mandatory: false` makes the trainer optional for area exits.
- `blockedItems` locks those pickups until the trainer is defeated.
- `blockedTrainers` locks those trainer battles until this trainer is defeated.
- `blockedConnections` locks only the listed portals/connections.
- Empty arrays remove that trainer's locks. If several trainers block the same
  target, all must be defeated.

IDs appear beside map markers and in the controls. The full original inventory is
in `docs/progression/source-inventory.json`; use the directional portal ID shown
in the app when editing connection locks.

`progression-overrides.json` is the only source of trainer-based map locks.
There are no implicit gym-clear, badge, League-order, rival, or area-visit gates.
Mark the trainers and specific connections you want to require in that file.
All dungeons and forests permit unlimited re-entry.
Pickups are collected once. Overworld TM markers are removed from play; their
source IDs remain reserved so other item IDs and old saves stay stable.

Restart the server after editing requirements. A new run is not needed for these
map changes. Older compatible saves keep their world, evolution graph, RNG state,
TM move mapping and active battle. Existing active battles retain their previous
AI version until they finish; new encounters use the imported FireRed AI.
Actions and battle turns save automatically. HP, PP, status, XP, randomized parties
and revealed information persist. Battle victories come from the battle engine.
Randomization settings remain documented in `RANDOMIZATION.md`.

## Validation

`node --test server/test/local-progression.test.cjs`

Trainer IDs use `T1`, `T2`, etc.; item IDs use `I1`, `I2`, etc.
The complete ID list with names and coordinates is in
`kaizo-map-game/data/map-ids.json`. IDs are fixed; do not renumber them.

Viridian City retains I7, I8 and I9. Healing remains available in Viridian Forest after battles, every town/city view, the League entrance, and Route 3 / Mt. Moon approach. Trainer locks on return connections follow the same editable policies as other connections.


## Complete Kanto adapter

`server/local-kanto.cjs` extends the early-map adapter without renumbering its IDs.
`playable-inventory.json` lists every playable zone, trainer, item, and directional
connection, including added overworld and staircase connections. Original atlas
portals retain `<group>:<index>:a` and `:b`, including the atlas spellings
`Vermillion Gym` and `Fuschia Gym`.

All newly added atlas trainers have editable optional policies appended to
`kaizo-map-game/data/progression-overrides.json`. The existing entries and their
manual requirements are preserved, with the specific Cerulean corrections requested
in `bugs and fixes.txt`: external trainer locks target Misty's entrance, and Route
5 requires the Cerulean rival rather than Misty or bridge trainers. All trainer
requirements, including gym/dojo exits and League connections, come only from the
override file. League trainer policies have their own editable entries.
Both Fuchsia approaches and both Cinnabar approaches are independent.

All dungeon floors, including Pokemon Tower, allow unlimited re-entry. Saved
dungeon visit history is retained but never blocks travel. Ordinary routes and cities
remain traversable in both directions according to the editable connection locks. Every connection has a blue travel marker; source atlas portal coordinates and IDs are retained.

The atlas omits Elite Four/Champion markers, so these use distinct
`league-indigo`, `league-bruno`, `league-agatha`, `league-lance`, and
`league-champion` IDs. Parties use the first-League FireRed reference declarations
in `pokefirered-reference/src/data/trainer_parties.h` (`sParty_EliteFour*`
and `sParty_ChampionFirstSquirtle`), with the preset boss expansion (up to six slots, copying the lowest level before the final slot) and 50% level increase once.
Their views reuse the atlas League approach because it supplies no League-room
artwork. Defeating the Champion displays completion while keeping the map open.

The source atlas has no Game Corner poster-grunt marker (it explicitly marks
this as TODO). The existing Rocket Hideout entrance is reused; no fake atlas ID
is assigned to an absent marker. Overworld TM markers are removed. The PC item, lab rival, test win, wild Run/Catch and sole-Pokemon
replacement controls retain their existing behavior.

## Gym TMs

Each gym leader awards one seeded random TM exactly once on victory, including
instant-win testing. Its move comes from the world's existing saved 50-TM move
mapping. Bag entries show the move and compatibility. Outside battle, replace a
move (or fill an empty slot) to teach it; the TM is consumed and the new move gets
full base PP. Other move PP, HP, status and XP are preserved.

Compatibility is a 50% roll derived from SHA-256 of the world seed and TM
number in a separate domain. It does not use level-up learnsets or consume world
RNG, and stays fixed through reloads, evolution and catching replacements.
Already-known moves cannot be taught again. The bottom testing dropdown lists
compatible TMs. Starter held-item pools exclude TMs; legacy saved starter TMs
are removed from held slots (the selected player's item returns to the bag).
Normal player move bans still apply in battle. Rewards, taught moves and inventory persist.

## Trainer move selection

`local-ai.cjs` interprets the original FireRed AI score scripts imported into
`local-data/firered-ai.json`. The import includes trainer flags, move effects,
constants, score tables and source hashes. Rebuild with:

`python server/tools/import-firered-ai.py pokefirered-reference`

All 350 playable trainer profiles resolve to source flags. Rivals, gym leaders and
Kanto League trainers use the three original smart scripts: bad-move checks,
viability, and trying to faint. Ordinary trainers use their source flags, including
advanced flags where FireRed assigns them. The two Rocket Giovanni fights use
basic AI in the reference; the gym Giovanni uses smart AI. Most leaders and rivals
share these scripts rather than having separate formulas for each character.

Scoring retains source probability thresholds and tie selection, uses the seeded
battle RNG, and reads battle history instead of the player's submitted choice.
Damage estimates adapt FireRed's AI base-power calculation to the simulator's
current battler stats, types, weather and effects. Normal simulator AI and forced
replacement selection retain their existing policies. Frame-for-frame ROM RNG
parity, trainer bag-item use and voluntary AI switching are not claimed.

## Battle environments and PP upgrades

Each new encounter saves its zone/floor, map name and environment in its replay
journal. The battle display shows that location. `server/local-terrain.cjs` maps
all zones to indoor, outdoor, cave or water; ship decks use water, ship interiors
use indoor, Seafoam floors use cave, and sea Routes 19?21 use water. Towns and
land routes use outdoor. This is map terrain, independent of weather.

Nature Power calls Swift / Razor Leaf / Shadow Ball / Surf respectively.
Secret Power has its normal 30% secondary chance: paralysis / sleep / flinch /
one-stage Attack reduction. Camouflage becomes Normal / Grass / Rock / Water.
These apply to both sides. Older active replays retain their indoor environment.

PP Up and PP Max have per-move Use buttons in the bag between battles. They
consume one item, increase maximum and current PP by the capacity gained, and
persist through healing, saves and encounters. Replacing a move removes its PP
upgrades. HP/status/PP recovery items remain battle-only under the existing rules.
Opponent stat panels show only total base stats (BST).

Celadon City includes a button-only Team Rocket Grunt encounter with ID
`celadon-rocket-grunt`. Its two seeded random opponents are exactly level 30,
with the existing enemy evolution rules. It has an optional editable policy in
`progression-overrides.json`, no atlas marker, and no rematch after victory.

Rival parties share a saved roster across Route 22 (early/late), Cerulean,
S.S. Anne, Pokemon Tower, Silph Co., and the Champion. The lab rival's exact
starter species occupies the highest-level slot (last slot on ties). Other
members are added only as the party grows and keep their species, IVs, nature,
gender, and ability. Returning members do not reroll or undergo forced evolution;
their moves follow the saved randomized learnset at the encounter's atlas level.
Older saves seed this roster from their earliest cached rival parties. Active
battle replay journals remain unchanged.
