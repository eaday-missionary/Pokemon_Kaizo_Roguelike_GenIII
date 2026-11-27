# Progression configuration

The implemented system reads the original map data and uses manually configured
requirements. See [IMPLEMENTATION.md](IMPLEMENTATION.md) for editing instructions.

Trainer identity and level mappings are in
`server/local-data/early-trainer-crosswalk.json`. All trainer parties use the
existing Kaizo randomizer. Manual locks are in
`kaizo-map-game/data/progression-overrides.json`; official challenge rules are in
`kaizo-map-game/data/progression.json`.

The accompanying schema and example describe the manual override file.
