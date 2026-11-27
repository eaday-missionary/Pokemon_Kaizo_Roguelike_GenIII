# Pokemon Roguelike Gen 3

A local Kaizo Ironmon battle prototype derived from Pokemon Showdown.
Choose from three randomized starters, then battle your rival. Each new run
generates a fresh world using the supplied UPR-ZX preset.

## Run

Install Node.js 22.18 or newer, then run:

```sh
cd server
npm install
npm run build:local
npm start
```

Open http://127.0.0.1:8080/ in your browser. After setup, Windows users can also use `Start Local Battles.cmd`.

See [README-KAIZO.md](README-KAIZO.md) for preset details and current scope.
[README-GEN3.md](README-GEN3.md) documents the underlying engine and its previous practice interface.
Original licenses remain in [client/LICENSE](client/LICENSE) and [server/LICENSE](server/LICENSE); the adapted randomizer is [GPL-3.0-or-later](server/local-data/randomizer-LICENSE.txt).
