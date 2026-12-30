# Portfolio

Scott Springer's portfolio site: one static page, no build step. Open `index.html` to view it.

It runs on GitHub Pages from the root of the `main` branch: https://this-is-scott-springer.github.io/portfolio/

## Files

- `index.html`: the whole site, with its styles and script inline.
- `Scott-Springer-Resume.pdf`: the résumé linked from the contact section.
- `preview.png`: the image shown when the site's link is shared (1200 x 630).
- `trailblazer.json`: Trailblazer rank, points and badges, shown in the skills section.
- `.github/workflows/trailblazer.yml`: refreshes `trailblazer.json` once a day.
- `img/`: screenshots of the fitness app, shown in its project tile.
- `fitness-app/`: a working copy of the fitness app that visitors can try. See "Fitness app demo" below.
- `_demo-build/`: what is needed to build that copy again. GitHub Pages does not publish this folder.

## Links to one project

Each project tile has its own address, so a link can open the page with that tile expanded:
`#coverage-app`, `#license-migration`, `#public-maps`, `#meeting-prep-agent`, `#handmade-by-suki` and `#fitness-app`.

## Fitness app demo

The fitness tile's "Try the app" button opens `fitness-app/`: https://this-is-scott-springer.github.io/portfolio/fitness-app/

It is the app's built files, not its source code. It opens with sample workouts, keeps everything in the visitor's own browser and works offline after the first visit. The program in it is the one the app ships with. The logged sessions and body measurements are made up.

A link can open the demo on one screen: add `#/calendar`, `#/progress` or `#/library` to the address. `_demo-build/README.md` explains how the demo differs from the real app and how to build it again.

## Trailblazer numbers

The site cannot ask Trailhead for the numbers itself, because that service only answers pages on salesforce.com. A scheduled GitHub Action asks instead, once a day, and saves the answer to `trailblazer.json`. To refresh it by hand, open the Actions tab, pick "Refresh Trailblazer stats" and run it.
