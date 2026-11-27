# Bundled reference sources

The source trees are included directly so a normal clone contains the battle
references and map assets without fetching submodules.

- `pokefirered-reference/`: https://github.com/pret/pokefirered at
  `ce6406d8c2eaf46d543c8a2606de0c3cb1951982`.
- `kaizo-map-game/`: https://github.com/kelseyyoung/FRLGIronmonMap at
  `1282f84d70f6102534c139d5eb5da1a320f68d4e`, with local map/progression edits
  and the bundled `src/IronmonMapUtils/` sources. See the included license.

For example, from the project root:

```
python server/tools/import-firered-ai.py pokefirered-reference
node server/tools/import-firered-evolutions.cjs pokefirered-reference
```

These import commands update generated reference data; running the app does not
require them. Local nested Git metadata is backed up under the ignored
`.research/vendor-git-backups/` directory.
