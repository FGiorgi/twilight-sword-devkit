# Twilight Sword devkit

Reusable test and release tools for the Twilight Sword Foundry v14 modules, so no chat has to rebuild them.
Repo: `FGiorgi/twilight-sword-devkit` (public, files on the main branch, not a release).

## Setup in a chat (≈10 s)
```bash
curl -sL -o /tmp/devkit.zip https://github.com/FGiorgi/twilight-sword-devkit/archive/refs/heads/main.zip \
  && unzip -oq /tmp/devkit.zip -d ~ && mv ~/twilight-sword-devkit-main ~/devkit && cd ~/devkit && npm i --silent jsdom@24
```
On Windows: Node.js and Git Bash are enough. Run `npm i` in the devkit folder; `contrast.mjs` uses the installed Microsoft Edge, `release.sh` uses Windows' own `tar.exe` when `zip` is missing.

## Tools
| Command | What it does |
|---|---|
| `./fetch.sh <module-id> [dest]` | Downloads and unzips the latest release (the source of truth). |
| `node smoke.mjs <module-dir> [--lang it] [--player] [--ready-script x.mjs]` | Loads the module into a Foundry v14 stand-in, fires init/setup/ready, reports thrown errors, settings, API and **unmocked APIs touched** (= things to verify against real v14). `--ready-script` runs your own checks after ready (open a window, post a card…): `export default async (ctx) => { … }`, ctx has `game, Hooks, messages, notes, window`. |
| `node i18n-audit.mjs <module-dir>` | Lists English UI strings without an Italian translation (lang/*.json and T()/t() literals vs IT_* dictionaries / i18n.js). |
| `node contrast.mjs page.html [--dark] [--shot out.png]` | Real-browser contrast check: every text ≥4.5:1 (3:1 large). Optional full-page screenshot. |
| `./release.sh <module-dir> <version>` | Bumps version + download URL, syntax-checks scripts and JSON, zips (no tests/), verifies the zip. Output in `../dist/<id>-<version>/`. |

## The mock (`lib/foundry-mock.mjs`)
Mocks: Hooks, game.settings, game.i18n (lang en/it), users/actors/items collections, ChatMessage (with preCreate/create hooks), Roll (seeded dice incl. kh/kl), ApplicationV2 **with the read-only `state` getter**, DialogV2, foundry.utils, CONST walls/grid, ui.notifications, jsdom DOM + browser globals.
Everything else is a recording stub: it never throws, and it appears under "unmocked APIs touched".

**Rule:** when code passes here but fails in real Foundry, the mock was wrong. Fix the mock in the same chat and include the updated devkit files in the reply so the user can commit them. That way the same bug can't come back.
