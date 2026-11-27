# Kaizo Ironmon prototype

Run with `Start Local Battles.cmd`, or `cd server` then `npm start`.
Open http://127.0.0.1:8080/. Choose one of three level 5 starters, then press
**Next encounter** to battle the level 8 rival. **New run** regenerates the world.
Choosing a starter automatically collects the randomized PC item once. Prohibited starter held items are stored in the bag; legal held items remain equipped. Open **Bag** to
swap or remove your held item before starting the encounter. Player move and held-item bans apply in every encounter. Healing items can be used from the bag
only during battle, consume a turn, and update the healing-item counter (HP,
status and PP recovery are usable, but only HP-restoring items count; reusable flutes and revives are excluded).
After winning, Continue to map opens Route 1, then Viridian City (items and unlimited healing), Route 2, Viridian Forest (unlimited healing), Pewter Gym, Route 3, Mt. Moon and the remaining Kanto areas through the Champion. Fainting ends the run. See [map controls and editable requirements](docs/progression/IMPLEMENTATION.md) and the [randomization contract](RANDOMIZATION.md).

Opponent abilities remain unknown until a public activation, and moves remain
unknown until used. Knowledge persists by species within the run; new rival moves
must be seen again. A new run clears this knowledge. Total player stats show the
nature's boosted (+) and reduced (-) stats.

## Randomizer preset

The supplied `321WRIE...` string is a settings string for UPR-ZX 4.6.0
(internal version 321), targeting **Fire Red (U) 1.1**. It does not contain a
numeric randomization seed. Each run generates its own 48-bit seed, displayed
above the starters. `createWorld(seed)` reproduces that world's data in this app.
It does not reproduce a byte-identical randomized ROM or UPR's ROM-wide RNG order.

`server/local-randomizer.cjs` validates and decodes this exact preset. It uses
UPR-style weighted stat redistribution within BST (including rounding drift),
Shedinja's 1 HP exception, randomized species abilities, and randomized level-up
moves at FireRed's original learn levels with four level 1 moves and a guaranteed
damaging move. The same species data applies to both battlers for the entire run.
IVs and nature vary for both player and trainer Pok?mon. PP starts without
PP Ups. Growth curves are Fluctuating for non-legendaries and Slow for legendaries.

The preset keeps Pokémon types and move power, type, accuracy, category and PP.
It bans trapping abilities and new Wonder Guard assignments, preserves Shedinja's
Wonder Guard, weights duplicate abilities together, and excludes bad starter
items, TMs, and Lucky Egg from starter held-item rolls. The rival takes the next
randomized starter slot, as requested by the preset's rival continuity option;
the rival has no held item. Trainer levels are raised 50%, rounded up at 7.5.

The generated world also contains randomized evolution targets (similar strength,
shared type where possible, matching growth curve, no cycles), TM moves, wild
held-item tables and a PC item roll. Helpers provide randomized field items,
trainer Pokémon (fully evolved from level 30), and consistent wild area mappings.
The early map connects trainer battles, item pickups, repeatable test wild encounters, move-learning choices, and automatic randomized level evolutions without overworld movement. Gym leaders award seeded random TMs; teach compatible moves from the bag outside battle. Each TM has a seed-based 50% compatibility roll, fixed across reloads and Pok?mon changes. Starter held items exclude TMs. Overworld TM markers are removed. Non-level evolution triggers are not implemented. See [the complete Kaizo reference](KAIZO-RULES.md). The bag starts empty until
automatic PC item pickup or removal of a held item. Starter selection is deliberately visible and manual as requested;
the full Kaizo restrictions and blind starter selection are not enforced yet.

## References and license

- [UPR-ZX v4.6.0 source](https://github.com/Ajarmar/universal-pokemon-randomizer-zx/tree/v4.6.0): Settings.java, AbstractRomHandler.java, Pokemon.java, Gen3Constants.java and Gen3Items.java.
- [FireRed level-up schedules](https://github.com/pret/pokefirered/blob/master/src/data/pokemon/level_up_learnsets.h). Import schedules and item IDs with `node tools/import-randomizer-data.cjs <source-directory>` from `server`; inputs are `firered-learnsets.h` and `Gen3Items.java`.
- [Kaizo rules](https://gist.github.com/valiant-code/adb18d248fa0fae7da6b639e2ee8f9c1#kaizo-ironmon-ruleset).

The randomizer module adapts UPR-ZX algorithms and is GPL-3.0-or-later; its license
is included in `server/local-data/randomizer-LICENSE.txt`. Existing upstream
licenses remain in place. This combined application must respect those licenses.

## Checks

From `server`:

```sh
node --test test/local-run.test.cjs test/local-randomizer.test.cjs test/local-battle.test.cjs test/local-mechanics.test.cjs test/local-growth.test.cjs
node test/local-browser.cjs
```

The browser smoke check uses an installed Edge (or `LOCAL_TEST_BROWSER`) in
headless mode and covers selection, rival combat, reset, mobile layout and local
assets. Original battle and mechanics helpers remain available for regression tests.

Healing is available in every town/city, the Forest and Route 3. Routes 2 and 22 have separate optional wild pools. Trainer-based map locks come only from `kaizo-map-game/data/progression-overrides.json`; there are no implicit gym, badge or area-visit gates. New Kaizo encounters use imported FireRed trainer AI flags and scoring scripts.
