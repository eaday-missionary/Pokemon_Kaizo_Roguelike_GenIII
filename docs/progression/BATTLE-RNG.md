# FireRed battle RNG review

Reference: local `pokefirered-reference/src/random.c`,
`include/random.h`, `src/battle_script_commands.c` and `src/battle_util.c`.

The local battle host now selects `gen3,<32-bit seed>` for both battle modes.
World generation continues to use its existing Java-compatible RNG.

Corrections made against the reference:

- FireRed LCG and upper-16-bit output, with modulo integer ranges.
- Secondary effects use `Random() % 100 <= chance`, including Serene Grace's
  doubling. Headbutt activates on 31 of the 100 possible residues (61 with
  Serene Grace), provided the target can flinch and has not already acted.
- Shed Skin uses one in three, rather than 33 in 100.
- Effect Spore chooses a nonzero two-bit result using rejection sampling.
- Multihit moves use FireRed's two-stage two-bit selection.
- Psywave rejects 4-bit rolls above 10 and uses 10-percentage-point increments.
- Present uses byte thresholds 102, 178 and 204.
- Repeated Protect/Detect/Endure use the 16-bit inclusive success threshold.

Other random call sites were reviewed for accuracy, critical hits, damage rolls,
Magnitude, sleep/confusion/trapping durations, paralysis, thawing, attraction,
contact abilities, and random move/type selection. Existing mechanics tests cover
damage/accuracy/status behavior and execution of all 354 moves and 76 abilities.
These execution checks are not an exhaustive proof of every interaction.

Regression tests compare the generator against independent integer arithmetic
and exhaust all 100 Headbutt secondary residues, with and without Serene Grace.
The simulator does not reproduce ROM frame timing or identical RNG consumption
across its AI and event scheduler.
