# Notes for AI helpers (ChatGPT / Codex, Claude)

This is a family travel app for a trip that is happening now. The website at
https://xcloutapp.github.io/japan-trip-app/ is served straight from the `main` branch
(GitHub Pages, root folder, no build step). **Anything merged into `main` goes live on
the family's phones within minutes**, so:

- Never push to `main`. Work on a branch and open a pull request; Steve reviews and merges.
- Keep each pull request small and say in plain words what changes for the family.
- Larger features (for example the Disney interactive map) get their own feature branch,
  such as `feature/disney-map`. Open task PRs into that branch, and one final PR from it into `main`.

## Private data: never add or ask for it

The repo is public. All family details are locked in `data/trip.enc.json` and
`data/files/*.enc`. Never commit, print or ask for:

- the unlocked `trip.json`, the family code, the parent PIN, the Firebase trip id,
- booking numbers, QR codes, passport pictures, receipts, phone numbers or emails,
- any API key, token or password.

Code can't read the trip data without the family code, so work from the code (`js/*.js`)
and, if test data is needed, make a small fake trip file outside the repo.

## How the app is built

- Plain HTML, CSS and JavaScript (`index.html`, `css/`, `js/`). No framework, no bundler.
- `sw.js` is the offline service worker. If you add, rename or remove a file under
  `css/ js/ fonts/ img/ data/`, run `node tools/release.mjs` so phones pick it up.
- `js/park.js` is the park day planner, `js/disney.js` the Disney Day mini-app
  (`#/disney/<date>`), `js/map.js` / `js/stepmap.js` the maps, `js/live.js` the live ride waits.
- `functions/` holds Firebase Cloud Functions; Steve deploys them himself. Don't change them
  unless asked.
- Preview a trip day by adding `?today=2026-12-21` to the address.
