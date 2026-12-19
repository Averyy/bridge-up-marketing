# Bridge page stills

The eight Welland bridge pages show a still of their bridge instead of the live 3D scene, so they load fast. Each bridge has a still with the deck down and one with it raised, in day, golden hour and night, framed for computers (`wide`, rendered at 4536 x 2835) and phones (`tall`, rendered at 1560 x 3376), then scaled down so fine steel stays clean. The one shown matches the live status and light: raised while the bridge is closed, closing or opening, as the bridge cards do.

How a page picks and shows it:

- The page's own inline script (`pictured` in `src/canal/content.ts`) asks for the picture at once. It uses the last known state from this visit, or the lowered bridge, and changes its mind if the live status arrives before the picture does.
- `engine/stills.js` (`stillOf`) names the right file from then on. `engine/early.js` crossfades to another one when the status, the light or the screen shape changes.
- A blurred copy from `src/canal/previews.json` sits behind it from the first paint.
- The home page, the bridge list and the bridge pages load all eight stills for the current light in the background once they are ready (`stockStills` in `engine/site.js`). That is about 1 MB on phones and up to 2.4 MB on large sharp screens, and is skipped with data saver on.

Files: `public/stills/<slug>-<down|up>-<light>-<wide|tall>-<width>-2.avif`, at 1512, 2268, 3024 and 3840 px wide for `wide` and 780, 1170 and 1290 px for `tall`. The `-2` is the version: a replaced picture gets a new number.

## Rendering them again

The stills are photographs of the 3D scene, taken on the bridge page itself, so the framing leaves room for the page's words and card. A bridge page loads its 3D only when asked with `?stage`.

1. `npm run build && npx next start -p 3200`.
2. `node design/stills/receive.mjs <outFolder>` saves each shot the browser sends it (port 4175). Playwright's own screenshot shrinks pictures taken at more than twice the screen's size, so the shots are taken through Chrome directly and posted here.
3. For each bridge, run the code from `render-bridge.mjs` in a Playwright Chrome page: `code(id, slug, region)` returns the function to run (Playwright MCP `browser_run_code_unsafe`, or `page.evaluate`-style runner). It takes both deck positions, all three lights and both shapes, with ships cleared, no film grain, full-quality trees (it waits for the sharp tree sheet) and reflections, and the English page (cookies cleared: the card's size moves the framing). Check one shot's size first: `wide` is 4536 px across and `tall` 1560.
4. `design/stills/encode.sh <outFolder>` writes the AVIF files into `public/stills` (10-bit, full colour detail, quality 72). It skips files that exist. For a new version, change the `-2` in `encode.sh`, `src/canal/content.ts` (`pictured`) and `engine/stills.js` (`stillOf`), then delete the old files. Browsers keep the stills for a day, so never replace one under the same name.
5. Run `node design/previews/build-previews.mjs` for new blurred copies.
6. Restart `next start` before checking: it lists `public/` once at start.
