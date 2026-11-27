# Randomization contract

The map uses the same `server/local-randomizer.cjs` world as starter selection and
the lab rival. The normal battle simulator remains independent and unrandomized.
This is an app adapter, **not a byte-identical UPR-ZX randomized ROM**.

Settings string (UPR-ZX 4.6.0, settings version 321, Fire Red U 1.1):

```
321WRIEEjIBAAQABwCRAAKeBhsECQEAFAACCQAuEgAAAAAABRi45ATkAYYICTIGBAIyAAUYEEZpcmUgUmVkIChVKSAxLjF0u1o648M4ig==
```

| Aspect | Required behavior / current implementation |
| --- | --- |
| Seed | Fresh 48-bit world seed per run; saved with its exact random-generator state. The settings string is not the seed. |
| Starters | Three randomized species and starter held items; original manual selection interface preserved. |
| Trainer species | Every party slot randomized through the existing trainer generator; saved once when first challenged. Rematches forbidden. |
| Party sizes / levels | Existing atlas data reused and checked against original FireRed parties. Levels already include +50%, nearest-integer rounding, cap 100. Brock already has three additional members. Never boost or expand twice. |
| Fully evolved trainers | Existing randomized evolution graph followed at level 30+, with cycle protection. |
| Species stats | Existing weighted redistribution within original BST, including its rounding behavior; Shedinja keeps 1 HP. Shared consistently across the run. |
| Actual total stats | Calculated by the FireRed engine from randomized species stats, six randomized IVs, randomized nature, level and earned EVs. Totals are not independently rolled; doing that would break the existing stat formula. |
| IVs / nature | All six IVs independently 0–31; nature randomized for **both player and trainers**. The old fixed trainer IVs/Hardy nature were removed to meet the requested per-Pokémon randomization. This is an explicit app extension, not an assertion about stock FireRed trainer generation. |
| Gender | Seeded selection respecting original species ratios; fixed-gender and genderless species retain those constraints. |
| Abilities | Existing species-level randomized ability slots; each Pokémon receives a seeded slot. Trapping/new Wonder Guard exclusions and Shedinja exception preserved. |
| Moves | Existing randomized species learnsets at original FireRed learn levels; four starting moves, guaranteed damaging move. Trainers get the last four available at their effective level. |
| Types / move attributes | **Unchanged by this preset.** Move power, accuracy, type, PP and Gen III categories remain original. STAB still uses current types and the engine's 1.5× calculation. |
| Items | Existing starter/PC/field item pools, exclusions and random rolls. Collected field items enter the shared bag once. Trainers remain without held items because that preset option is off. |
| Evolutions / growth | Existing randomized evolution targets and growth curves retained: Fluctuating non-legendaries, Slow legendaries. After gaining a level, original FireRed level-evolution conditions are checked at battle end; evolution cannot be cancelled. The target uses its saved randomized species stats, ability pool and learnset, with fresh individual IVs, nature, gender and ability selection and zero EVs. Its current-level moves replace the old moves. Level, XP, held item, damage and status carry over. Stone/trade/friendship/beauty evolution is not converted to a level condition. |
| Player move learning | Every original FireRed level-up slot maps to its saved randomized move, including two or more slots on one level. When leveling up, choose a move to replace or skip; this costs no battle turn. Choices persist through reloads, including the final knockout. |
| Wild Pokémon / TMs | Route 1, Route 2 (both sections share one pool), Route 22 and Viridian Forest each keep three randomized species per run, each available at levels 5 and 8. Every encounter rolls individual IVs, nature, gender, ability and held item using the existing generator. Encounters repeat without limit. Guaranteed Run/Catch are testing features; catching replaces the sole party member. Each gym leader awards one seeded random TM from the saved TM mapping. Each TM has a 50% compatibility roll derived from the world seed and TM number, fixed across reloads and Pok?mon changes; teaching consumes the TM. Overworld TM markers are removed. |
| Continuity | Player level, XP, EVs, HP, status, PP and held item survive encounters. Species move/ability knowledge survives areas, battles, page reloads and server restarts. |
| Persistence | Local save includes generated world, RNG state, parties, collected loot, bag, knowledge and progression. An active battle is recovered by deterministic replay from its exact checkpoint, battle seed and accepted actions. |

Battle randomness uses FireRed's 32-bit LCG (`state * 0x41C64E6D + 0x6073`,
upper 16 bits returned) and modulo range reduction, separately from the existing
UPR world-generation RNG. Battle seeds and accepted actions are saved for replay.
The simulator's event order and AI consume random numbers independently of ROM
frame timing; matching a ROM's complete random sequence is not claimed.

Learnset imports select the FireRed preprocessor branch (Dugtrio and Deoxys have
version-specific declarations). Older saves retain existing randomized moves and
RNG state, with only surplus Dugtrio/Deoxys learning slots removed.

`Win battle (test)` bypasses combat and awards the battle's progression victory.
It does not manufacture knockout XP or loot. It is available in every battle for
development. Prohibited player moves and held items are blocked in all encounters,
including the lab and wild encounters. This requested project policy is stricter
than the source rules' lab exception. Mimic/Metronome/Snatch exceptions remain;
opponents and the normal simulator remain unrestricted. Prohibited bag items
(flutes, revives, battle boosts) are rejected by the bag engine itself. Held-item
effects are suppressed even when a prohibited item is acquired during battle.

Evolution mapping is generated once per new world's seed and saved. The decoded
preset enables similar strength, shared-type preference (Eevee uses the original
target's primary type), and forced changes. Growth curves must match, split
branches must be distinct, cycles are prohibited, and generated chains are capped
at ten stages (the optional three-stage limit is off). Original evolutionary
stage never limits targets. BST matching uses randomized species stats, UPR's
Shedinja power adjustment, expanding integer 10%/5% windows and previously-picked
target avoidance. Type matching falls back only if no typed candidate survives
mandatory filters, as in UPR ZX. Player and enemy evolution destinations share
this graph; only enemy trainers, including the rival, are forced to a terminal
species at level 30+. Existing saves keep their already-generated mappings;
start a new run to use the corrected generator.

References: [UPR-ZX 4.6.0](https://github.com/Ajarmar/universal-pokemon-randomizer-zx/tree/v4.6.0),
[official IronMON rules](https://gist.github.com/valiant-code/adb18d248fa0fae7da6b639e2ee8f9c1).
The original adapter's ROM-wide RNG-order and rounding limitations still apply.
Do not describe this prototype as complete Kaizo compliance; see
[implemented restrictions and remaining gaps](docs/progression/IMPLEMENTATION.md).

Viridian City includes all three atlas item markers (I7, I8, I9). Viridian City healing is unlimited. Forest healing remains available after trainer battles. Town/city views and Route 3 also provide healing. All trainer-based connection locks come from progression-overrides.json.
