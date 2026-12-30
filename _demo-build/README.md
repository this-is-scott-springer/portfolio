# How the fitness app demo is built

`fitness-app/` in this repo is a built copy of the Personal Training app, made for the portfolio. The app's own source code is not in this repo. This folder holds what is needed to build the demo again from that source. GitHub Pages does not publish folders that start with an underscore, so nothing here is on the site.

## What the demo changes

The demo is built from the app's `src` folder with two edits, which `build.mjs` makes on a copy and checks as it goes:

1. `main.tsx` uses hash routing, so the app works from a subfolder and a page refresh never fails on a static host.
2. `App.tsx` calls `seedDemo()` once the app's own first-run setup has finished.

Everything else is the app's code as written.

## Sample data

`demo-src/demoSeed.ts` loads the sample data. It installs the app's own program with the app's own seeder, moves it with the app's own plan shift so that today always falls in week 8 of 20, and logs made-up sessions for every planned day before today. The loads and reps are invented. They follow the same rule the app coaches from: add reps until every set reaches the top of the range, then add weight.

The sample data refreshes on a later day if the visitor has not changed anything. Once they log or edit something, their copy is left alone until they press "Start over" in the bar at the top.

## Other files

- `demo-src/head-extra.html` and `demo-src/body-extra.html`: the bar at the top of the demo, with the link back to the portfolio and the "Start over" button. Adding `?embed=1` to the address hides the bar.
- `demo-src/sw.js`: lets the demo work offline after the first visit. It only controls pages inside `fitness-app/`.
- `shims/date-fns.js`: the date functions the app imports, listed one by one.

## Building it again

You need the app's project folder, with its packages installed, and [esbuild](https://esbuild.github.io/).

1. Copy the app's `src` folder and `node_modules` folder into this folder.
2. Copy `favicon.svg`, `apple-touch-icon.png`, `pwa-192.png` and `pwa-512.png` from the app's `public` folder into a `public` folder here.
3. Run `ESBUILD=/path/to/esbuild node build.mjs ../fitness-app --demo`. `ESBUILD` is the folder of the esbuild package. Leave it out if `esbuild` is installed where Node can find it.

If the app starts using a date function that is not in `shims/date-fns.js`, the build stops and names it. Add a line for it there.

The screenshots in `img/` were taken from this demo at 390 by 844, with `?embed=1`.
