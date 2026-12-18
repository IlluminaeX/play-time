# PlayTime for Millennium

A [Millennium](https://steambrew.app) port of [SDH-PlayTime](https://github.com/0u73r-h34v3n/SDH-PlayTime)
(Decky Loader / Steam Deck): track the time you spend gaming, with daily, weekly, monthly and yearly
reports, per-game history, a year in review and more. Works for Steam games and non-Steam shortcuts.

Original plugin by ma3a, Kernel Panic and ynhhoJ, BSD-3-Clause (see `LICENSE`).

## Install

Requires Millennium and [Node.js](https://nodejs.org).

```sh
npm install
npm run deploy    # builds dist/playtime and copies it to <Steam>/millennium/plugins/playtime
```

(`npm run build` only builds `dist/playtime`.) Restart Steam and enable **PlayTime** in Millennium's
settings. The plugin uses the same folder layout as the other plugins there: `plugin.json`,
`backend/*.lua` and `.millennium/Dist/index.js`.

## Where the data lives

`<Steam>/config/playtime-millennium/`

| File | Content |
| --- | --- |
| `playtime_<steamid>.json` | sessions, tracking status, associations and checksums of one Steam user |
| `settings.json` | plugin settings |
| `backups/` | one copy per day of use, the last 14 are kept |
| `exports/`, `imports/` | where "Export" writes and "Import" reads |

## How it differs from the Decky version

| | SDH-PlayTime | This port |
| --- | --- | --- |
| UI | React + `@decky/ui` | the same React code on Millennium's matching components (`frontend/shim`) |
| Backend | Python + SQLite | storage in Lua (`backend/`), all statistics in TypeScript (`frontend/backend`) |
| Build | rollup + Decky CLI | `scripts/build.mjs` (esbuild), React and Millennium's UI come from Steam's globals |
| Data | SQLite per user | one JSON document per user (same information: sessions, manual corrections, tracking status, parent/child associations, file checksums) |
| Running games | MobX observer on `SteamUIStore` | compares Steam's running apps every 3 s and reacts to app lifetime notifications |
| File checksums | Python `hashlib` | `certutil` / `sha256sum` (whole file instead of first+last 16 MB) |

Not carried over: importing an existing SDH-PlayTime SQLite database. The data model is the same, so a
converter that writes the JSON format (see `frontend/backend/types.ts`) into `imports/` is
straightforward, but none is included yet.

## Extras added in this port

- **Crash recovery**: running games are written to disk every 30 s, so a killed Steam loses at most 30 s.
- **Sleep handling**: a gap of more than 20 s between checks is treated as the PC sleeping and is not counted.
- **Daily backups** (last 14 days) and an atomic write for every save; an unreadable data file is kept as `*.corrupt-*.json` instead of being overwritten.
- **Export / import** of all data as JSON (Settings > Goals & Backup).
- **Daily goal** notification.
- **Activity heatmap** for the last 12 months.
- Sessions longer than a day are split over every day they touch, not just the first midnight.
- **Steam playtime import**: whenever the plugin loads (when it is enabled and on every Steam start), each game is raised to the lifetime total Steam reports. Only the difference is added, so nothing counts twice, and games you corrected by hand are left alone. These totals show in All Time only, Steam does not say which days they were played.
- **Non-Steam Playtimes compatibility**: its dated sessions become history, and a total set with its "Playtime" button becomes PlayTime's total (one way, within 10 s). Games are matched by name, so a shortcut renamed since it was played is not picked up.
- Spacewar (app 480, Steam's example app) is never shown. Its time is still recorded, but counts in no view.
- Hidden and ignored games are also left out of the daily/weekly/monthly views, as the tracking-status help text promises.

## Development

```sh
npm run typecheck        # tsc
npx tsx --test tests/engine.test.mts   # backend/statistics tests (no Steam needed)
```
