import fs from "node:fs";
import path from "node:path";
import en from "../../messages/en.json";
import previews from "./previews.json";
import { Locale, routing } from "@/i18n/routing";
import { BRIDGE_CONTENT } from "@/content/bridges";
import { REGION_META } from "@/content/regions";
import { BRIDGE_SLUGS, REGION_PAGE_ORDER } from "@/lib/bridgeSlugs";
import { fetchBridgeStatics, RawBridgeStatic, RawClosureDurations } from "@/lib/bridgeStats";
import { ANDROID_BETA_URL, APP_STORE_URL, SITE_URL, seawayContactUrl } from "@/lib/config";
import { localePath as rawLocalePath, jsonLdHtml } from "@/lib/seo";
import { loadMessages } from "@/i18n/messages";

const localePath = (l: Locale, to: string) => rawLocalePath(l, to === "/" ? "" : to);

export type Messages = typeof en;

export const APP = APP_STORE_URL;
export const COFFEE = "https://buymeacoffee.com/averyy";
export const LIGHTS = ["day", "golden", "night"] as const;

const MODEL: Record<string, "bascule" | "lift" | "double"> = {
  "lakeshore-rd": "bascule",
  "carlton-st": "bascule",
  "queenston-st": "double",
  "glendale-ave": "lift",
  "highway-20": "lift",
  "main-st": "bascule",
  "mellanby-ave": "bascule",
  "clarence-st": "lift",
};

export interface CanalBridge {
  id: string;
  slug: string;
  region: string;
  regionName: string;
  path: string;
  name: string;
  alias?: string;
  no?: string;
  city: string;
  intro: string;
  avg: number;
  lo: number;
  hi: number;
  warn: number;
  wlo: number;
  whi: number;
  n: number;
  d: RawClosureDurations;
  at: { lat: number; lng: number };
  how?: string;
  pic: boolean;
  spans?: { id: string; label: string }[];
  apiName: string;
}

export interface Ctx {
  locale: Locale;
  M: Messages;
  L: Messages["live"];
  bridges: CanalBridge[];
  p: (path: string) => string;
  seaway: (s: string) => string;
  beta: string;
}

export const fill = (s: string, v: Record<string, string | number | undefined>) =>
  s.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? String(v[k]) : m));

export const attr = (t: string | number) =>
  String(t).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const ZERO: RawClosureDurations = { under_9m: 0, "10_15m": 0, "16_30m": 0, "31_60m": 0, over_60m: 0 };

export const typo = (locale: Locale, s: string) =>
  locale === "fr"
    ? s.replace(/ ([:;!?»])/g, "\u00a0$1").replace(/« /g, "«\u00a0").replace(/([\p{L}\d»)])([?!])(?=\s|$|<|")/gu, "$1\u00a0$2")
    : s;

const typoDeep = <T,>(locale: Locale, v: T): T =>
  (typeof v === "string"
    ? typo(locale, v)
    : v && typeof v === "object"
      ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typoDeep(locale, x)]))
      : v) as T;

export async function canalContext(locale: Locale): Promise<Ctx> {
  const M = typoDeep(locale, await loadMessages(locale));
  const L = M.live;
  const statics: Record<string, RawBridgeStatic> = await fetchBridgeStatics();
  const how = { bascule: L.howBascule, lift: L.howLift, double: L.howDouble };
  const bridges = Object.entries(BRIDGE_SLUGS)
    .filter(([id, e]) => e.page && !!statics[id]?.statistics?.average_closure_duration)
    .map(([id, e]): CanalBridge => {
      const c = BRIDGE_CONTENT[e.slug];
      const s = statics[id];
      const t = s?.statistics ?? {};
      const R = REGION_META[e.regionId].display[locale];
      const round = (x: number | undefined) => Math.round(x ?? 0);
      return {
        id,
        slug: e.slug,
        region: e.regionId,
        regionName: R.name,
        path: `/bridges/${e.regionId}/${e.slug}`,
        name: c.name,
        alias: c.aliasName,
        no: c.canalNumber,
        city: c.city ?? R.city,
        intro: typo(locale, c.intro[locale] ?? c.intro.en ?? ""),
        avg: round(t.average_closure_duration),
        lo: round(t.closure_ci?.lower),
        hi: round(t.closure_ci?.upper),
        warn: t.average_raising_soon ? round(t.average_raising_soon) : 0,
        wlo: round(t.raising_soon_ci?.lower),
        whi: round(t.raising_soon_ci?.upper),
        n: t.total_entries ?? 0,
        d: t.closure_durations ?? ZERO,
        at: s?.coordinates ?? { lat: 0, lng: 0 },
        how: MODEL[e.slug] ? how[MODEL[e.slug]] : undefined,
        pic: !!MODEL[e.slug],
        spans: c.spans?.map((x) => ({ id: x.apiId, label: x.label[locale] ?? x.label.en ?? "" })),
        apiName: s?.name ?? c.name,
      };
    });
  const p = (to: string) => {
    const [base, hash] = to.split("#");
    const [pathOnly, query] = base.split("?");
    const out = localePath(locale, pathOnly || "/");
    return `${out}${query ? `?${query}` : ""}${hash !== undefined ? `#${hash}` : ""}`;
  };
  const seaway = (s: string) =>
    s.replace(/<link>(.*?)<\/link>/, `<a href="${seawayContactUrl(locale)}" target="_blank" rel="noopener">$1</a>`);
  return { locale, M, L, bridges, p, seaway, beta: ANDROID_BETA_URL };
}

export const inRegion = (c: Ctx, r: string) => c.bridges.filter((b) => b.region === r);
export const welland = (c: Ctx) => c.bridges.filter((b) => b.no);
export const ids = (list: CanalBridge[]) => list.flatMap((b) => b.spans?.map((s) => s.id) ?? [b.id]).join();
export const regionName = (c: Ctx, r: string) => REGION_META[r].display[c.locale].name;
export { REGION_META, REGION_PAGE_ORDER, SITE_URL };

export const url = (c: Ctx, to: string, l: Locale = c.locale) => {
  const pth = localePath(l, to);
  return pth === "/" ? SITE_URL : `${SITE_URL}${pth}`;
};

export const ld = (o: unknown) => `<script type="application/ld+json">${jsonLdHtml(o)}</script>`;

export const trail = (c: Ctx, ...steps: [string, string][]) => ({
  "@type": "BreadcrumbList",
  itemListElement: [[c.M.bridgePages.breadcrumbHome, "/"] as [string, string], ...steps].map(([name, to], i) => ({
    "@type": "ListItem",
    position: i + 1,
    name,
    item: url(c, to),
  })),
});

export const listing = (c: Ctx, name: string, to: string, items: CanalBridge[]) => ({
  "@type": "CollectionPage",
  "@id": `${url(c, to)}#page`,
  name,
  url: url(c, to),
  mainEntity: {
    "@type": "ItemList",
    itemListElement: items.map((b, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: fill(c.M.bridgePages.h1, { bridge: b.name }),
      url: url(c, b.path),
    })),
  },
});

export const supportFaq = (c: Ctx) =>
  ({ ...c.M.support.faq, ...(c.beta ? { a7: c.L.beta.faqSupport } : {}) }) as unknown as Record<string, string>;

export const pricingFaq = (c: Ctx) =>
  ({ ...c.M.pricing.faq, ...(c.beta ? { a4: c.L.beta.faqPricing } : {}) }) as unknown as Record<string, string>;

export const questions = (f: Record<string, string>) => ({
  "@type": "FAQPage",
  mainEntity: Object.keys(f)
    .filter((k) => /^q\d/.test(k))
    .map((k) => ({
      "@type": "Question",
      name: f[k],
      acceptedAnswer: { "@type": "Answer", text: f["a" + k.slice(1)].replace(/<\/?\w+>/g, "") },
    })),
});

export const preview = (name: string, light: string) => {
  const tiny = (previews as Record<string, Record<string, Record<string, string>>>)[name]?.[light];
  return tiny
    ? ` style="${Object.entries(tiny)
        .map(([shape, data]) => `--${shape}:url(data:image/webp;base64,${data})`)
        .join(";")}"`
    : "";
};

export const backdrop = (name: string) => {
  const tiny = (previews as Record<string, Record<string, Record<string, string>>>)[name];
  return tiny
    ? ` style="${LIGHTS.flatMap((l) => Object.entries(tiny[l]).map(([shape, data]) => `--${l}-${shape}:url(data:image/webp;base64,${data})`)).join(";")}"`
    : "";
};

export const shot = (
  name: string,
  { tall = true, alt = "", style = "", attrs = "" }: { tall?: boolean; alt?: string; style?: string; attrs?: string } = {}
) =>
  `<div class="shot"${style ? ` style="${style}"` : ""}${attrs}>${LIGHTS.map(
    (l) =>
      `<picture data-l="${l}"${preview(name, l)}>${
        tall ? `<source media="(max-width: 820px) and (orientation: portrait)" srcset="/shots/${name}-tall-${l}.avif">` : ""
      }<img src="/shots/${name}${tall ? "-wide" : ""}-${l}.avif" alt="${attr(alt)}" loading="lazy" decoding="async"></picture>`
  ).join("")}</div>`;

export const SUN_SCRIPT = `(function(){var q=new URLSearchParams(location.search).get('light'),s=null;try{s=sessionStorage.getItem('light')}catch(e){}var l=q||s;if(!/^(day|golden|night)$/.test(l)){var n=new Date(),p={};new Intl.DateTimeFormat('en-US',{timeZone:'America/Toronto',hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'}).formatToParts(n).forEach(function(x){p[x.type]=+x.value});var r=Math.PI/180,d=(2*n-n.getTimezoneOffset()*6e4-Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second))/864e5-10957.5,g=(357.529+.98560028*d)*r,a=(280.459+.98564736*d+1.915*Math.sin(g))*r,e=23.439*r,c=Math.asin(Math.sin(e)*Math.sin(a)),o=Math.atan2(Math.cos(e)*Math.sin(a),Math.cos(a)),h=((18.697374558+24.06570982441908*d)*15-79.2)*r-o,t=Math.asin(Math.sin(43.1*r)*Math.sin(c)+Math.cos(43.1*r)*Math.cos(c)*Math.cos(h))/r;l=t>9?'day':t>-5?'golden':'night'}document.body.dataset.light=l})()`;

const SUN: Record<string, string> = {
  day: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 3v2.4M12 18.6v2.4M3 12h2.4M18.6 12H21M5.64 5.64l1.7 1.7M16.66 16.66l1.7 1.7M5.64 18.36l1.7-1.7M16.66 7.34l1.7-1.7"/></svg>',
  golden: '<svg viewBox="0 0 24 24"><path d="M3 18.5h18M7 18.5a5 5 0 0 1 10 0M12 6.5v3M4.9 11.4 7 13.5M19.1 11.4 17 13.5"/></svg>',
  night: '<svg viewBox="0 0 24 24"><path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z"/></svg>',
};

export const APPLE =
  '<svg class="apple" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/></svg>';

const GO = '<svg class="go" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 12h16M13.5 5.5 20 12l-6.5 6.5"/></svg>';
const OUT = '<svg class="go" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 17.5 17.5 6.5M8 6.5h9.5V16"/></svg>';
const SHUT = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 5l14 14M19 5 5 19"/></svg>';

export const betaOpen = (c: Ctx, cls: string, label: string, step = 1) =>
  c.beta ? `<button class="${cls} droid" type="button" commandfor="beta" command="show-modal" data-beta="${step}">${label}</button>` : "";

const betaArt = () =>
  `<picture class="beta-art" aria-hidden="true"><source media="(min-aspect-ratio: 4/3) and (min-width: 900px)" srcset="/beta/passage-wide-1-1440.avif 1440w, /beta/passage-wide-1-2880.avif 2880w" sizes="100vw"><img src="/beta/passage-tall-1-1080.avif" srcset="/beta/passage-tall-1-720.avif 720w, /beta/passage-tall-1-1080.avif 1080w, /beta/passage-tall-1-1200.avif 1200w, /beta/passage-tall-1-1440.avif 1440w" sizes="106vw" alt="" loading="lazy" decoding="async"></picture>`;

const betaSay = (c: Ctx, inPage: boolean) => {
  const B = c.L.beta;
  return `<h2 class="beta-title">${B.titleA}<br>${B.titleB}</h2><p class="beta-lead">${B.lead}</p><button class="beta-go" type="button"${
    inPage ? ' commandfor="beta" command="show-modal"' : ""
  } data-beta="2">${B.cta}${GO}</button><p class="beta-free">${B.free}</p>`;
};

const betaDialog = (c: Ctx) => {
  if (!c.beta) return "";
  const B = c.L.beta;
  const steps = [
    [B.step1, B.step1Body],
    [B.step2, B.step2Body],
    [B.step3, B.step3Body],
  ];
  return `<dialog id="beta" class="beta" aria-label="${attr(B.dialog)}" data-at="1">${betaArt()}<div class="beta-top"><span class="brand"><img src="/icons/BridgeUp-Logo-2-120.webp" alt="" width="34" height="34"><span>Bridge Up</span></span><form method="dialog"><button class="beta-x" aria-label="${attr(
    B.close
  )}">${SHUT}</button></form></div><div class="beta-ask">${betaSay(c, false)}</div><div class="beta-how"><div class="beta-sky">${betaArt()}</div><h2 class="beta-head" tabindex="-1">${B.joinTitle}</h2><ol>${steps
    .map(([h, b]) => `<li><b>${h}</b><span>${b}</span></li>`)
    .join("")}</ol><a class="beta-go" href="${attr(c.beta)}" target="_blank" rel="noopener">${B.join}${OUT}</a><p class="beta-free">${B.free}</p></div></dialog>`;
};

const betaEnd = (c: Ctx) =>
  c.beta ? `<section class="opening beta-end droid">${betaArt()}<div class="beta-ask">${betaSay(c, true)}</div></section>` : "";

const lights = (c: Ctx, id: boolean, words = false) => {
  const names: [string, string, string][] = [
    ["day", c.L.lightDay, c.L.lightDay],
    ["golden", c.L.lightGolden, c.L.lightGoldenShort],
    ["night", c.L.lightNight, c.L.lightNight],
  ];
  return `<div class="light"${id ? ' id="light"' : ""} role="group" aria-label="${attr(c.L.lightGroup)}">${names
    .map(
      ([l, full, short]) =>
        `<button type="button" data-l="${l}"${words ? "" : ` aria-label="${attr(full)}"`}>${SUN[l]}${words ? short : ""}</button>`
    )
    .join("")}</div>`;
};

const here = (pth: string, h: string) =>
  h === "/"
    ? pth === "/"
    : h === "/bridges"
      ? pth === h
      : h === "/bridges/list"
        ? pth.startsWith("/bridges/") && pth !== "/bridges"
        : pth.startsWith(h);

const languages = (c: Ctx, pth: string) =>
  `<nav class="langs" aria-label="${attr(c.L.language)}">${routing.locales
    .map(
      (l) =>
        `<a href="${localePath(l, pth)}" hreflang="${l}" lang="${l}"${l === c.locale ? ' aria-current="true"' : ""}>${l.toUpperCase()}</a>`
    )
    .join("")}</nav>`;

export const header = (c: Ctx, pth: string) => {
  const { M, L, p } = c;
  const nav: [string, string][] = [
    ["/", M.nav.home],
    ["/bridges", M.nav.liveMap],
    ["/bridges/list", M.nav.allBridges],
    ["/pricing", M.nav.pricing],
    ["/about", M.nav.about],
  ];
  const phone: [string, string][] = [
    ["/bridges/list", M.nav.allBridges],
    ["/bridges", M.nav.liveMap],
    ["/bridges/welland-canal", L.wellandCanal],
    ["/pricing", M.nav.pricing],
    ["/about", M.nav.about],
    ["/support", M.footer.support],
  ];
  const brand = `<a class="brand" href="${p("/")}"><img src="/icons/BridgeUp-Logo-2-120.webp" alt="" width="34" height="34"><span>Bridge Up</span></a>`;
  return `<a class="skip" href="#main">${L.skip}</a>
<header class="bar">
  ${brand}
  <nav aria-label="${attr(L.navMain)}">${nav.map(([h, t]) => `<a href="${p(h)}"${here(pth, h) ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
  <p class="stamp" data-stamp hidden></p>
  <div class="tools">${lights(c, true)}<a class="solid small ios" href="${APP}">${APPLE}${M.nav.getTheApp}</a>${betaOpen(c, "solid small", L.beta.button)}<button class="burger" type="button" popovertarget="menu" aria-label="${attr(M.nav.toggleMenu)}"><i></i><i></i></button></div>
</header>
<div id="menu" popover aria-label="${attr(M.nav.toggleMenu)}">${brand}<button class="shut" type="button" popovertarget="menu" popovertargetaction="hide" aria-label="${attr(M.nav.closeMenu)}"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg></button><nav aria-label="${attr(L.navPhone)}">${phone.map(([h, t]) => `<a href="${p(h)}"${pth === h ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>${lights(c, false, true)}${languages(c, pth)}</div>${betaDialog(c)}`;
};

export const footer = (c: Ctx, pth: string) => {
  const { M, L, p } = c;
  const W = welland(c);
  return `<footer class="foot"><div class="foot-in">
  <p class="foot-line"><b>${L.footHeading}</b><span data-tally="${ids(W)}"><span class="sk">${L.checkingLive}</span></span></p>
  <svg class="foot-live" role="img" aria-label="${attr(L.footLiveLabel)}"></svg>
  <div class="foot-cols">
    <div><a class="brand" href="${p("/")}"><img src="/icons/BridgeUp-Logo-2-120.webp" alt="" width="34" height="34"><span>Bridge Up</span></a><p>${M.footer.brandDescription}</p></div>
    <div><h2>${M.footer.product}</h2><ul><li><a href="${p("/bridges")}">${M.footer.map}</a></li><li><a href="${p("/bridges/list")}">${M.footer.bridges}</a></li><li><a href="${p("/bridges/welland-canal")}">${L.wellandCanal}</a></li><li><a href="${p("/pricing")}">${M.footer.pricing}</a></li><li class="ios"><a href="${APP}">${M.footer.download}</a></li>${c.beta ? `<li class="droid">${betaOpen(c, "link", L.beta.button)}</li>` : ""}</ul></div>
    <div><h2>${M.footer.more}</h2><ul><li><a href="${p("/about")}">${M.footer.about}</a></li><li><a href="${p("/support")}">${M.footer.support}</a></li><li><a href="${COFFEE}">${M.footer.buyMeCoffee}</a></li></ul></div>
    <div><h2>${M.footer.legal}</h2><ul><li><a href="${p("/privacy")}">${M.footer.privacyPolicy}</a></li><li><a href="${p("/terms")}">${M.footer.termsOfService}</a></li></ul>${languages(c, pth)}</div>
  </div>
  <nav class="foot-bridges" aria-label="${attr(L.byRegion)}">${REGION_PAGE_ORDER.map(
    (r) =>
      `<div><h2><a href="${p(`/bridges/${r}`)}">${regionName(c, r)}</a></h2><ul>${inRegion(c, r)
        .map((b) => `<li><a href="${p(b.path)}">${b.name}</a></li>`)
        .join("")}</ul></div>`
  ).join("")}</nav>
  <div class="fine"><p>${c.seaway(M.footer.disclaimer)} ${L.fineCredits}</p><p>© ${Math.max(2027, new Date().getFullYear())} ${M.footer.copyright}<br>${M.footer.madeWith}</p></div>
</div></footer>`;
};

export const film = (name: string) =>
  LIGHTS.map(
    (l) =>
      `<video data-l="${l}" muted loop playsinline disablepictureinpicture preload="none" aria-hidden="true">${["tall", "wide"]
        .map((k) =>
          [
            ["av1", "av01.0.12M.08"],
            ["hevc", "hvc1"],
          ]
            .map(
              ([cd, codec]) =>
                `<source${k === "tall" ? ' media="(max-width: 820px) and (orientation: portrait)"' : ""} src="/shots/${name}-${k}-${l}.${cd}.mp4" type='video/mp4; codecs="${codec}"'>`
            )
            .join("")
        )
        .join("")}</video>`
  ).join("");

const breakLast = (s: string) => {
  const i = s.lastIndexOf(" ");
  return i > 0 ? `${s.slice(0, i)}<br>${s.slice(i + 1)}` : s;
};

export const closing = (c: Ctx) =>
  `${betaEnd(c)}<section class="opening${c.beta ? " ios" : ""}" style="position:relative;z-index:1">${shot("cross", { style: "--at:68% 50%" }).replace(
    /<\/div>$/,
    `${film("cross")}</div>`
  )}<div class="say"><h2 class="big grand">${breakLast(c.M.download.heading)}</h2><p class="lead">${c.M.download.description}</p><div class="acts"><a class="solid" href="${APP}">${APPLE}${c.M.hero.ctaButton}</a></div><p class="note" style="margin-top:18px">${c.M.download.requirements.replace(" • ", ". ")}</p></div></section>`;

export const crumbs = (c: Ctx, ...more: [string, string][]) =>
  `<nav class="crumbs" aria-label="${attr(c.M.bridgePages.breadcrumbLabel)}">${(
    [
      ["/", c.M.bridgePages.breadcrumbHome],
      ["/bridges/list", c.M.bridgePages.breadcrumbBridges],
      ...more,
    ] as [string, string][]
  )
    .map(([h, t]) => `<a href="${c.p(h)}">${t}</a>`)
    .join('<span aria-hidden="true">/</span>')}</nav>`;

export const pictured = (slug: string, id: string) =>
  `<img id="poster" alt="" aria-hidden="true" fetchpriority="high" decoding="async" sizes="100vw"><script>(function(p){if(/[?&]stage(&|=|$)/.test(location.search)){document.body.classList.replace('pictured','loading');return}var n=innerWidth<821,w=n?[780,1170,1290]:[1512,2268,3024,3840],e=window.__early,up='',c;try{up=','+sessionStorage.getItem('raised')+','}catch(x){}function set(s){var k=s+'-'+document.body.dataset.light+'-'+(n?'tall':'wide');if(p.dataset.key===k)return;p.dataset.key=k;p.srcset=w.map(function(x){return '/stills/${slug}-'+k+'-'+x+'-2.avif '+x+'w'}).join(', ')}p.onload=function(){if(!performance.getEntriesByType('paint').length)p.style.transition='none';p.classList.add('up')};set(up.indexOf(',${id},')<0?'down':'up');if(e&&e.bridges){c=e.bridges.then(function(r){r.clone().json().then(function(d){var l=d&&d.bridges&&d.bridges[${JSON.stringify(id)}];l=l&&l.live;if(l&&l.last_updated&&!p.classList.contains('up'))set(/^(Closed|Closing|Opening)$/.test(l.status)?'up':'down')},function(){});return r});c.catch(function(){});e.bridges=c}})(document.getElementById('poster'))</script>`;

export const still = (slug: string, tall = "tall", saved: Record<string, string> = {}) =>
  `<img id="poster" alt="" aria-hidden="true" fetchpriority="high" decoding="async"><script>(function(p,m){var s=null;try{s=m[localStorage.getItem('bridge')]}catch(e){}if(s&&s!=='${slug}')p.parentNode.removeAttribute('style');if(!/\\?.*noposter/.test(location.href)&&scrollY<40){p.onload=function(){p.classList.add('up')};p.src='/posters/'+(s||'${slug}')+'-'+document.body.dataset.light+'-'+(innerWidth<821?'${tall}':'wide')+'.webp'}})(document.getElementById('poster'),${JSON.stringify(saved)})</script>`;

const CHARTS = path.join(process.cwd(), "src/canal/charts");

export const chart = (c: Ctx, b: CanalBridge, big = false) => {
  const svg = fs.readFileSync(path.join(CHARTS, `${b.slug}.svg`), "utf8");
  const km = Number(svg.match(/viewBox="\S+ \S+ (\S+)/)?.[1] ?? 250) / 250;
  return `<div class="chart" style="--km:${km}">${svg}<span class="mark" data-bridge="${b.id}"><i></i><b>${fill(c.M.bridgePages.h1, { bridge: b.name })}</b></span><span class="scale-bar" aria-hidden="true"><i></i>1 km</span></div>${
    big ? `<a class="osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${c.L.osm}</a>` : ""
  }`;
};

export const row = (c: Ctx, b: CanalBridge) =>
  `<a class="row" href="${c.p(b.path)}" data-bridge="${b.id}" data-title="${attr(b.name)}" data-how="${attr(
    [b.no && fill(c.L.wellandBridgeNo, { no: b.no }), b.how].filter(Boolean).join(". ") || b.city
  )}"><img class="sk" data-icon src="/icons/status.unknown-light.svg" alt=""><span><b>${b.name}</b><small>${b.city}</small></span><span class="st">${
    b.spans
      ? b.spans
          .map((s) => `<span class="span" data-span="${s.id}" data-label="${attr(s.label)}">${s.label}: <span class="sk">${c.L.checkingLower}</span></span>`)
          .join("")
      : `<span class="sk" data-short>${c.L.checking}</span><span class="est" data-est hidden></span>`
  }<small>${fill(c.L.closuresAverage, { avg: b.avg })}</small></span></a>`;

export const tile = (c: Ctx, b: CanalBridge) =>
  `<a class="tile rise" href="${c.p(b.path)}" data-bridge="${b.id}"><span class="pic">${
    b.pic
      ? shot(`card-${b.slug}`, { tall: false }) + shot(`card-${b.slug}-up`, { tall: false }).replace('class="shot"', 'class="shot raised"')
      : chart(c, b)
  }</span><b>${b.name}</b><p><img class="sk" data-icon src="/icons/status.unknown-light.svg" alt=""><span class="sk" data-short>${c.L.checking}</span></p><span class="est" data-est hidden></span>${
    b.lo && b.hi ? `<small>${fill(c.L.typicalClosure, { lo: b.lo, hi: b.hi })}</small>` : ""
  }</a>`;

export const faq = (f: Record<string, string>) =>
  `<div class="faq">${Object.keys(f)
    .filter((k) => /^q\d/.test(k))
    .map(
      (k) =>
        `<details><summary>${f[k]}</summary><p>${f["a" + k.slice(1)].replace(
          /<aishub>(.*?)<\/aishub>/,
          '<a href="https://www.aishub.net/" target="_blank" rel="noopener">$1</a>'
        )}</p></details>`
    )
    .join("")}</div>`;

export const device = (name: string, w: number, h: number, alt: string, large?: { width: number; sizes: string; small?: number }) =>
  `<div class="kit">${["day", "night"]
    .map((l) => `<img data-d="${l}" src="/shots/${name}-${l}.avif"${large ? ` srcset="${large.small ? `/shots/${name}-${l}-small.avif ${large.small}w, ` : ""}/shots/${name}-${l}.avif ${w}w, /shots/${name}-${l}-large.avif ${large.width}w" sizes="${large.sizes}"` : ""} width="${w}" height="${h}" alt="${attr(alt)}" loading="lazy" decoding="async">`)
    .join("")}</div>`;

export const turningPhone = (name: string, alt: string) =>
  `<div class="kit" data-turn="${name}">${["day", "night"]
    .map((l) => `<picture data-d="${l}"><source media="(max-width: 820px)" srcset="/shots/${name}-turn/${l}/19.avif"><img src="/shots/${name}-turn/${l}/27.avif" width="1200" height="1800" alt="${attr(alt)}" loading="lazy" decoding="async"></picture>`)
    .join("")}</div>`;

const PORTRAIT_LIGHTS = (b: CanalBridge, up: boolean) =>
  LIGHTS.map(
    (l) => `<picture data-l="${l}"><img src="/shots/card-${b.slug}${up ? "-up" : ""}-${l}.avif" alt="" loading="lazy" decoding="async"></picture>`
  ).join("");

const portrait = (b: CanalBridge) =>
  `<div class="shot" data-for="${b.id}" data-bridge="${b.id}"><span class="down">${PORTRAIT_LIGHTS(b, false)}</span><span class="raised">${PORTRAIT_LIGHTS(b, true)}</span></div>`;

export const look = (c: Ctx, list: CanalBridge[]) =>
  `<div class="look" aria-hidden="true">${shot("lake", { tall: true })
    .replace('class="shot"', 'class="shot plain"')
    .replaceAll("lake-wide", "lake-tall")}${list
    .map((b) => (b.pic ? portrait(b) : `<div class="shot" data-for="${b.id}">${chart(c, b)}</div>`))
    .join("")}<div class="cap"><div><b></b><span></span></div></div></div>`;

export const boardList = (c: Ctx, regions: readonly string[]) =>
  regions
    .map((r) => {
      const R = REGION_META[r].display[c.locale];
      const list = inRegion(c, r);
      const towns = [...new Set(list.map((b) => b.city))];
      const name = towns.length > 1 && towns.includes(R.name) ? [R.name, ...towns.filter((t) => t !== R.name)].join(" & ") : R.name;
      return `<section class="region" aria-labelledby="r-${r}"><header><h2 id="r-${r}">${name}</h2><a href="${c.p(`/bridges/${r}`)}">${c.M.bridgeList.viewRegion}</a></header>${list
        .map((b) => row(c, b))
        .join("")}</section>`;
    })
    .join("");
