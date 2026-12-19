# Bridge Up

Website for **Bridge Up**, a real-time bridge status app for the St. Lawrence Seaway region: [www.bridgeup.app](https://www.bridgeup.app).

## About Bridge Up

Never wait at a closed bridge again. Bridge Up provides real-time bridge status and reopening predictions for lift bridges across Ontario and Quebec.

### Key features

- **Real-time status** - Know instantly whether a bridge is open, closed, or closing soon
- **Reopening predictions** - 95% confidence intervals from the 300 most recent closures of each bridge
- **Live boat tracking** - See which ship is the reason, and what is coming next
- **CarPlay** - Glanceable bridge status while driving
- **Interactive map** - All 15 bridges across 5 regions at a glance
- **Multilingual** - English, French, and Spanish
- **Always free** - No subscriptions, no paywalls

### Coverage area

- **St. Catharines** - Highway 20, Glendale Ave, Queenston St, Lakeshore Rd, Carlton St
- **Port Colborne** - Clarence St, Main St, Mellanby Ave
- **Montréal** - Ste-Catherine, Victoria Downstream, Victoria Upstream
- **Beauharnois** - Larocque Bridge, St-Louis-de-Gonzague
- **Kahnawake** - CP Railway Bridge 7A, CP Railway Bridge 7B

## The website

The home page opens on a live 3D model of the Welland Canal, drawn in the browser from the real bridge and ship data, by day, at golden hour and at night. Scrolling flies the camera from one bridge out to the whole canal. On phones the opening is followed by a live list of the bridges instead of the canal map.

- **3D scene**: WebGPU, then WebGL 2, then a still picture where neither is available
- **Bridge pages**: live status and closure records. The Welland bridges show a still, raised or lowered to match the status; the Montréal ones show a drawn map
- **Region pages, Welland Canal guide, bridge list**: live status for every road bridge
- **Street map** (`/bridges`): the Mapbox map with every bridge and boat

The site only reads from the Bridge Up API. It never writes to it.

## Tech stack

- [Next.js 16](https://nextjs.org/) and [React 19](https://react.dev/)
- [TypeScript](https://www.typescriptlang.org/)
- [three.js](https://threejs.org/) (WebGPU and TSL) - the live canal
- [next-intl](https://next-intl.dev/) - English, French and Spanish
- [Mapbox GL](https://www.mapbox.com/), [Tailwind CSS 4](https://tailwindcss.com/) and [Floating UI](https://floating-ui.com/) - the street map
- [Vercel Analytics](https://vercel.com/analytics) - web analytics

## Development

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # unit tests
npm run lint
npm run build
```

### Environment variables

Create a `.env.local` file:

```
NEXT_PUBLIC_MAPBOX_TOKEN=your_mapbox_token
NEXT_PUBLIC_MAPBOX_STYLE=mapbox://styles/mapbox/dark-v11
```

`NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_WS_URL` are optional and default to the live API.

### Where things are

| Path | What it holds |
| --- | --- |
| `src/canal/` | Every page except the street map: markup, styles and the 3D engine |
| `src/canal/engine/` | Browser code: the scene, live data, status wording, light |
| `src/components/`, `src/lib/` | The street map, its data, shared settings and SEO helpers |
| `src/content/` | Written copy for bridges and regions |
| `messages/` | All interface text in `en.json`, `fr.json` and `es.json` |
| `public/` | Pictures, 3D models, icons and fonts |
| `design/` | Tools that make the pictures and icons |

### Pictures

- `design/stills/README.md` explains how the bridge page stills are made.
- `node design/previews/build-previews.mjs` makes the tiny blurred copies shown while large pictures load. It needs `avifdec` (`brew install libavif`). Run it after changing a picture it covers.
- Browsers keep pictures for a day, so a replaced picture needs a new file name. A new picture folder in `public/` must be added to the caching rule in `next.config.ts`; a test checks this.

### Languages

English has no prefix; French and Spanish do:

- English: `/`, `/about`, `/bridges`
- French: `/fr`, `/fr/about`, `/fr/bridges`
- Spanish: `/es`, `/es/about`, `/es/bridges`

Any text change goes into all three files in `messages/`.

## Deployment

The site runs on [Vercel](https://vercel.com). Every push to `main` goes live.

## License

All rights reserved.
