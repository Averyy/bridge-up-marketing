import {
  APP,
  APPLE,
  attr,
  betaOpen,
  preview,
  COFFEE,
  CanalBridge,
  Ctx,
  LIGHTS,
  REGION_META,
  REGION_PAGE_ORDER,
  boardList,
  chart,
  closing,
  crumbs,
  device,
  turningPhone,
  faq,
  fill,
  ids,
  inRegion,
  look,
  pricingFaq,
  regionName,
  row,
  shot,
  supportFaq,
  still,
  backdrop,
  pictured,
  tile,
  typo,
  welland,
} from "./content";
import { getBridgeEditorial } from "@/content/bridges";
import type { BridgeNames } from "@/lib/bridges";
import { BRIDGE_SLUGS } from "@/lib/bridgeSlugs";

const tight = (html: string) => (Math.max(...html.replace(/<[^>]+>/g, " ").split(/[\s\-/]+/).map((w) => w.length)) >= 12 ? ' class="tight"' : "");

export function streetMapNames(c: Ctx): BridgeNames | undefined {
  if (c.locale === "en") return undefined;
  const railway = (number: string) => fill(c.M.bridges.railwayBridge, { number });
  const bridges: Record<string, string> = { K_CPRailwayBridgeA: railway("7A"), K_CPRailwayBridgeB: railway("7B") };
  for (const [id, { slug }] of Object.entries(BRIDGE_SLUGS)) {
    const at = getBridgeEditorial(slug, c.locale);
    if (!at) continue;
    if (at.spans) for (const { apiId, label } of at.spans) bridges[apiId] = `${at.name} (${label.charAt(0).toLocaleLowerCase(c.locale)}${label.slice(1)})`;
    else bridges[id] = at.name;
  }
  return { bridges, regions: Object.fromEntries(REGION_PAGE_ORDER.map((r) => [r, regionName(c, r)])) };
}

export function streetMapDirectory(c: Ctx) {
  const { M, p } = c;
  const G = M.bridges;
  const how = Object.entries(G)
    .filter(([k]) => /^howBody/.test(k))
    .map(([, v]) => `<p class="body">${v}</p>`)
    .join("");
  return `<div class="sheet"><section class="band"><div class="wrap">
  <h1 class="mid">${G.directoryTitle}</h1><div class="split" style="margin-top:26px"><p class="lead">${G.directoryBody1}</p><p class="body">${G.directoryBody2}</p></div>
  ${REGION_PAGE_ORDER.map((r) => {
    const R = REGION_META[r].display[c.locale];
    return `<section class="region" style="margin-top:clamp(44px,5vw,76px)" aria-labelledby="m-${r}"><header><h2 id="m-${r}">${R.name}</h2><a href="${p(`/bridges/${r}`)}">${M.bridgeList.viewRegion}</a></header><p class="note" style="max-width:70ch;margin-bottom:14px">${typo(c.locale, R.description)}</p>${inRegion(c, r)
      .map((b) => row(c, b))
      .join("")}</section>`;
  }).join("")}
  <div class="acts"><a class="line" href="${p("/bridges/welland-canal")}">${G.directoryWellandLink}</a><a class="line" href="${p("/bridges/list")}">${G.directoryListLink}</a></div>
  ${G.howTitle ? `<div class="split" style="margin-top:clamp(60px,8vw,120px)"><h2 class="big">${G.howTitle}</h2><div>${how}</div></div>` : ""}
</div></section></div>`;
}

export function listPage(c: Ctx) {
  const { M, p } = c;
  return `<main id="main" class="info"><div class="wrap listing">
  <div class="board-top"><div><h1${tight(M.bridgeList.h1)}>${M.bridgeList.h1}</h1></div><p class="tally" data-tally="${ids(c.bridges)}"></p></div>
  <div class="split" style="margin-bottom:clamp(50px,6vw,100px)"><p class="lead" style="grid-column:1/-1;max-width:40em">${M.bridgeList.intro}</p></div>
  <div class="board"><div class="board-list">${boardList(c, REGION_PAGE_ORDER)}<p class="note"><a href="${p("/bridges/welland-canal")}">${M.bridgePages.canalHubLink}</a></p></div>${look(c, c.bridges)}</div>
</div><div style="height:clamp(60px,8vw,130px)"></div></main>`;
}

export function regionPage(c: Ctx, r: string) {
  const { M, p } = c;
  const R = REGION_META[r].display[c.locale];
  const list = inRegion(c, r);
  const h1 = fill(M.regionHub.h1Template, { region: R.name });
  return `<main id="main" class="info"><div class="wrap listing">
  <div class="board-top"><div>${crumbs(c)}<h1${R.name.length > 24 ? ' class="long"' : ""}>${h1}</h1></div><p class="tally" data-tally="${ids(list)}"></p></div>
  <p class="lead" style="max-width:42em;margin-bottom:clamp(36px,4vw,64px)">${typo(c.locale, R.description)}</p>
  <div class="board"><div class="board-list"><section class="region">${list.map((b) => row(c, b)).join("")}</section><div class="acts"><a class="line" href="${p(`/bridges?region=${r}`)}">${M.bridgePages.viewOnMap}</a>${
    list[0]?.no ? `<a class="line" href="${p("/bridges/welland-canal")}">${M.bridgePages.canalHubLink}</a>` : ""
  }<a class="line" href="${REGION_META[r].seawayUrl}" target="_blank" rel="noopener">${M.bridgePages.officialStatus}</a></div><p class="note" style="margin-top:22px;max-width:46ch">${c.seaway(
    M.bridgePages.independentNote
  )}</p></div>${look(c, list)}</div>
</div><div style="height:clamp(60px,8vw,130px)"></div></main>`;
}

export function canalPage(c: Ctx) {
  const { M, L, p } = c;
  const H = M.canalHub;
  const W = welland(c);
  const cut = H.cascade1.indexOf(L.cascadeSplit);
  const [c1, c1b] = cut > 0 ? [H.cascade1.slice(0, cut).trim(), H.cascade1.slice(cut)] : [H.cascade1, ""];
  return `<main id="main" class="info">
<section class="opening short">${shot("welland", { style: "--at:64% 62%;--at-tall:55% 50%" })}<div class="say">${crumbs(c)}<h1${tight(L.canalH1)}>${L.canalH1}</h1><p class="lead" data-tally="${ids(W)}"><span class="sk">${L.checkingLive}</span></p></div></section>
<div class="sheet">
  <section class="band first"><div class="wrap"><div class="climb" tabindex="0" role="group" aria-label="${L.climbLabel}"><svg id="climb"></svg></div><ol class="course" id="line" aria-label="${L.courseLabel}"></ol>
    <div class="ends"><span>${L.lakeOntario}</span><span>${L.lakeErieHigher}</span></div>
    <div class="trip"><p class="note" style="max-width:56ch">${H.orderNote} ${L.tripNote}</p><span style="display:flex;gap:12px;align-items:center"><span class="tagged" id="tripflag" hidden>${L.sampleTrip}</span><button class="line" type="button" id="trip">${L.followShip}</button></span></div></div></section>
  <section class="band tight"><div class="wrap split"><h2 class="big rise">${L.uphillTitle}</h2><p class="lead rise">${H.intro}</p></div></section>
  <section class="band tight"><div class="wrap split"><h2 class="big rise">${H.cascadeTitle}</h2><div class="rise"><p class="lead">${c1}</p>${c1b ? `<p class="body" style="margin-top:22px">${c1b}</p>` : ""}</div></div></section>
  <section class="band tint"><div class="wrap"><h2 class="big rise">${L.allEight}</h2><div class="cards">${W.map((b) => tile(c, b)).join("")}</div></div></section>
  <section class="band"><div class="wrap split"><div class="rise"><h2 class="big">${H.avoidTitle}</h2><p class="body" style="max-width:34em">${H.avoid1}</p></div>
    <div class="defs rise"><div><b>Garden City Skyway</b><span>${L.skywayWhere}</span></div><div><b>Thorold Tunnel</b><span>${L.thoroldWhere}</span></div><div><b>Main Street Tunnel</b><span>Welland</span></div><div><b>Townline Tunnel</b><span>${L.townlineWhere}</span></div></div></div></section>
  <section class="band tight"><div class="wrap"><h2 class="big rise">${H.factsTitle}</h2>
    <div class="nums"><div class="rise"><b>43<small>km</small></b><span>${L.factKm}</span></div><div class="rise"><b>99<small>m</small></b><span>${L.factClimb}</span></div><div class="rise"><b>12<small>h</small></b><span>${L.factTransit}</span></div><div class="rise"><b>11</b><span>${L.factVessels}</span></div></div>
    <div class="split rise" style="margin-top:clamp(40px,5vw,72px)"><p class="body">${H.facts1}</p><p class="body" style="margin-top:0">${H.facts2}</p></div></div></section>
  <section class="band tight"><div class="wrap"><div class="years">
    <div class="rise"><b>1928</b><p>${L.year1928}</p></div><div class="rise"><b>1929</b><p>${L.year1929}</p></div><div class="rise"><b>1932</b><p>${L.year1932}</p></div><div class="rise"><b>2001</b><p>${L.year2001}</p></div></div>
    <div class="acts"><a class="solid to3d" href="${p("/#map")}">${L.seeIn3d}</a><a class="line" href="${p("/bridges?region=st-catharines")}">${M.bridgePages.viewOnMap}</a><a class="line" href="${p("/bridges/st-catharines")}">${regionName(c, "st-catharines")}</a><a class="line" href="${p("/bridges/port-colborne")}">${regionName(c, "port-colborne")}</a></div><p class="note" style="margin-top:22px">${c.seaway(M.bridgePages.independentNote)}</p></div></section>
</div></main>`;
}

const BUCKETS = ["under_9m", "10_15m", "16_30m", "31_60m", "over_60m"] as const;

export function bridgePage(c: Ctx, b: CanalBridge) {
  const { M, L, p } = c;
  const B = M.bridgePages;
  const labels = [B.durUnder9, B.dur10_15, B.dur16_30, B.dur31_60, L.durOver60];
  const total = BUCKETS.reduce((a, k) => a + (b.d[k] ?? 0), 0), sum = total || 1;
  const top = BUCKETS.reduce((a, k) => Math.max(a, b.d[k] ?? 0), 0);
  const near = inRegion(c, b.region)
    .filter((x) => x !== b)
    .sort((x, y) => Math.hypot(x.at.lat - b.at.lat, x.at.lng - b.at.lng) - Math.hypot(y.at.lat - b.at.lat, y.at.lng - b.at.lng))
    .slice(0, 2);
  const map = `https://www.google.com/maps/search/?api=1&query=${b.at.lat},${b.at.lng}`;
  const today = new Date().toLocaleDateString(c.locale === "en" ? "en-CA" : c.locale === "fr" ? "fr-CA" : "es-MX", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "America/Toronto",
  });
  const h1 = fill(B.h1, { bridge: b.name });
  const tail = ` ${L.bridgeWord}`;
  const aka = b.alias ? ` <span class="aka">(${b.alias})</span>` : "";
  const h1html = h1.endsWith(tail)
    ? h1.slice(0, -tail.length) + (b.alias ? `${aka}<br>${L.bridgeWord}` : tail)
    : h1.replace(b.name, `${b.name}${aka}`);
  const where = b.no
    ? fill(L.wellandBridgeAt, { no: b.no, city: b.city })
    : fill(L.cityOnWaterway, { city: b.city, waterway: REGION_META[b.region].display[c.locale].waterway });
  const pitch = [b.alias && fill(L.alsoKnownAs, { alias: b.alias }), where].filter(Boolean).join(" ");
  const actions = `<a class="solid" href="${map}" target="_blank" rel="noopener">${B.directions}</a><a class="line" href="${p(`/bridges?region=${b.region}`)}">${B.viewOnMap}</a>`;
  const head = `${crumbs(c, [`/bridges/${b.region}`, b.regionName])}<h1>${h1html}</h1>`;
  const state = `<div class="state"><img class="sk" src="/icons/status.unknown-light.svg" alt="" width="44" height="44"><strong class="sk">${L.checking}</strong></div>`;
  const bar = (t: string) => `<span class="sk" aria-hidden="true">${t}</span>`;
  const foot = `<div class="nowfoot" aria-hidden="true"><span class="when sk">${L.skUpdated}</span></div>`;
  const checking = b.pic
    ? `${state}<div class="facts">${bar(L.skSince)}${bar(L.skConstruction)}</div>${foot}`
    : `${b.spans ? `<p class="real">${b.spans[0].label}</p>` : ""}${state}${(b.spans ?? [])
        .slice(1)
        .map((s) => `<div class="also"><img class="sk" src="/icons/status.unknown-light.svg" alt=""><span><b>${s.label}</b> ${bar(L.skSpan)}</span></div>`)
        .join("")}<div class="facts">${b.spans ? "" : bar(L.skSince)}${bar(L.skConstruction)}<span>${fill(L.closuresAverage, { avg: b.avg })}</span></div>${foot}`;
  const open = b.pic
    ? `<section class="stage-page"><div class="film" id="film"><div class="stage" id="stage"${backdrop(`still ${b.slug}`)}>${pictured(b.slug, b.id)}<canvas id="view" aria-hidden="true"></canvas><div id="labels" aria-hidden="true"></div><section class="hero" id="hero"><div class="say">${head}<p class="pitch">${pitch}</p></div><div class="now" id="now"><div class="answer" id="answer" aria-live="polite">${checking}</div></div><div class="more"><div class="actions">${actions}</div></div></section></div></div></section>`
    : `<section class="opening charted${b.name.length > 14 ? " long" : ""}">${chart(c, b, true)}<div class="say">${head}<p class="lead">${pitch}</p></div><div class="now under"><div class="answer" data-answer="${b.id}" data-name="${b.name}" data-avg="${fill(
        L.closuresAverage,
        { avg: b.avg }
      )}"${b.spans ? ` data-spans="${b.spans.map((s) => `${s.id}|${s.label}`).join(";")}"` : ""} aria-live="polite">${checking}</div></div><div class="acts under">${actions}</div></section>`;
  const bars = BUCKETS.map((k, i) => {
    const v = b.d[k] ?? 0;
    const pc = Math.round((v / sum) * 100);
    return `<div${v === top ? ' class="top"' : ""}><span>${labels[i]}</span><i style="--w:${pc ? ((v / sum) * 100).toFixed(1) : 0}%"></i><b>${pc}%</b></div>`;
  }).join("");
  return `<main id="main" class="info">${open}
<div class="sheet">
  ${b.pic ? `<div class="wrap way">${actions}</div>` : ""}
  <section class="band"><div class="wrap split"><div class="rise"><h2 class="big">${B.closuresHeading}</h2><p class="body">${B.closuresNote}</p></div><div class="rise"><ul class="planned" data-planned="${b.id}" hidden></ul><p class="lead sk" data-none data-empty="${attr(B.noClosures)}" data-off="${attr(B.closuresUnavailable)}">${B.noClosures}</p></div></div></section>
  <section class="band tight"><div class="wrap split"><h2 class="big rise">${fill(L.usuallyLast, { avg: b.avg })}</h2><div class="rise"><p class="lead">${fill(B.answer, {
    date: today,
    bridge: b.name,
    city: b.city,
    avg: b.avg,
    ciLow: b.lo,
    ciHigh: b.hi,
    n: b.n,
  })}</p><p class="body" style="margin-top:24px">${b.intro}</p></div></div></section>
  <section class="band tight"><div class="wrap"><div class="nums"><div class="rise"><b>${b.avg}<small>min</small></b><span>${B.statClosure}${b.lo && b.hi ? `, ${fill(B.minutesRange, { low: b.lo, high: b.hi })}` : ""}</span></div>${
    b.warn
      ? `<div class="rise"><b>${b.warn}<small>min</small></b><span>${B.statClosingSoon}${b.whi ? `, ${fill(B.minutesRange, { low: b.wlo, high: b.whi })}` : ""}</span></div>`
      : ""
  }<div class="rise"><b style="font-size:clamp(28px,2.8vw,42px);line-height:1.45" data-changed="${b.id}" class="sk">10:00 a.m.</b><span>${B.statChanged}</span></div></div></div></section>
  ${total ? `<section class="band tint"><div class="wrap split"><h2 class="big rise">${B.durationsHeading}</h2><div class="rise"><div class="bars">${bars}<div class="scale" aria-hidden="true"><span></span><i><u>0</u><u>50%</u><u>100%</u></i><b></b></div></div><p class="note" style="margin-top:26px">${fill(
    L.recordsNote,
    { n: b.n }
  )}</p></div></div></section>` : ""}
  ${
    near.length
      ? `<section class="band tight"><div class="wrap"><h2 class="big rise">${B.nearbyHeading}</h2><div class="cards two">${near
          .map((x) => tile(c, x))
          .join("")}</div><div class="acts"><a class="line" href="${p(`/bridges/${b.region}`)}">${fill(B.viewAllRegion, { region: b.regionName })}</a>${
          b.no ? `<a class="line" href="${p("/bridges/welland-canal")}">${B.canalHubLink}</a>` : ""
        }<a class="line" href="${REGION_META[b.region].seawayUrl}" target="_blank" rel="noopener">${B.officialStatus}</a></div><p class="note" style="margin-top:22px">${c.seaway(
          B.independentNote
        )}</p></div></section>`
      : ""
  }
</div></main>`;
}

export function pricingPage(c: Ctx) {
  const { M } = c;
  const P = M.pricing;
  return `<main id="main">
<section class="opening">${shot("pricing", { style: "--at:72% 50%" })}<div class="say"><h1${tight(P.heading + " " + P.headingHighlight)}>${P.heading}<br>${P.headingHighlight}</h1><p class="lead">${P.subheading}</p><div class="acts"><a class="solid ios" href="${APP}">${APPLE}${M.nav.getTheApp}</a>${betaOpen(c, "solid", c.L.beta.button)}</div></div>
  <div class="corner now price"><p class="sum"><b>${P.card.price.replace(/ /g, "\u00a0")}</b><span>${P.card.priceDescription}. ${P.card.description2}</span></p><ul>${Object.values(P.features)
    .map((f) => `<li>${f}</li>`)
    .join("")}</ul></div></section>
<div class="sheet">
  <section class="band tint"><div class="wrap split"><h2 class="big rise">${P.support.heading}</h2><div class="rise"><p class="lead">${P.support.description}.</p><div class="acts"><a class="line" href="${COFFEE}" target="_blank" rel="noopener">${P.support.button}</a></div></div></div></section>
  <section class="band"><div class="wrap split"><h2 class="big rise">${P.faq.heading}</h2>${faq(pricingFaq(c))}</div></section>
</div>${closing(c)}</main>`;
}

export function aboutPage(c: Ctx) {
  const { M, L } = c;
  const A = M.about;
  const S = A.story;
  return `<main id="main">
<section class="opening">${shot("about", { style: "--at:78% 50%;--at-tall:60% 50%" })}<div class="say"><h1${tight(L.aboutH1)}>${L.aboutH1}</h1><p class="lead">${S.paragraph1}</p></div></section>
<div class="sheet">
  <section class="band story"><div class="wrap"><div class="seat rise"><div class="shot" style="--at:50% 100%;--at-tall:50% 100%">${LIGHTS.map(
    (l) => `<picture data-l="${l}"><img src="/shots/road-tall-${l}.avif" alt="" loading="lazy" decoding="async"></picture>`
  ).join("")}</div>${device(c.locale === "en" ? "car2" : `car2-${c.locale}`, 2600, 1300, M.features.smartTracking.carPlayMapAlt)}</div><div class="tale"><p class="rise">${S.paragraph2}</p><p class="rise strong">${S.paragraph3}</p><p class="rise">${S.paragraph4} <a href="mailto:support@bridgeup.app">${S.email}</a> ${S.or} <a href="https://www.linkedin.com/in/avery-levitt/" target="_blank" rel="noopener">${S.linkedin}</a>${S.paragraph4End} <a href="${COFFEE}" target="_blank" rel="noopener">${S.buyMeCoffee}</a>.</p></div></div></section>
  <section class="band tint"><div class="wrap"><div class="nums"><div class="rise"><b>15</b><span>${A.stats.bridgesMonitored}</span></div><div class="rise"><b>5</b><span>${A.stats.regionsCovered}</span></div><div class="rise"><b>300</b><span>${A.stats.closuresAnalyzed}</span></div><div class="rise"><b>95<small>%</small></b><span>${A.stats.predictionConfidence}</span></div></div></div></section>
</div>${closing(c)}</main>`;
}

export function supportPage(c: Ctx) {
  const { M, L } = c;
  const U = M.support;
  return `<main id="main">
<section class="opening short">${shot("support", { style: "--at:84% 58%" })}<div class="say"><h1${tight(U.heading)}>${U.heading}</h1><p class="lead">${U.contact.description}</p><div class="acts"><a class="solid" href="mailto:support@bridgeup.app">support@bridgeup.app</a></div></div></section>
<div class="sheet">
  <section class="band"><div class="wrap split"><h2 class="big rise">${U.faq.heading}</h2>${faq(supportFaq(c))}</div></section>
  <section class="band tint"><div class="wrap split"><h2 class="big rise">${L.notOperator}</h2><p class="lead rise">${c.seaway(U.contact.notice).replace(/<strong>.*?<\/strong> /, "")}</p></div></section>
  <section class="band"><div class="wrap split"><h2 class="big rise">${U.appInfo.heading}</h2><div class="defs rise"><div><b>${U.appInfo.appName}</b><span>Bridge Up</span></div><div><b>${U.appInfo.platform}</b><span>iOS 26+</span></div><div><b>${U.appInfo.developer}</b><span>Avery Levitt</span></div><div><b>${U.appInfo.contact}</b><span><a href="mailto:support@bridgeup.app">support@bridgeup.app</a></span></div></div></div></section>
</div></main>`;
}

export function notFoundPage(c: Ctx) {
  const { M, L, p } = c;
  return `<main id="main"><section class="opening">${shot("bow", { style: "--at:70% 50%;--at-tall:50% 60%" })}<div class="say"><h1${tight(L.notFoundH1)}>${L.notFoundH1}</h1><p class="lead">${L.notFoundLead}</p><div class="acts"><a class="solid" href="${p("/")}">${M.nav.home}</a><a class="line" href="${p("/bridges/list")}">${M.bridgePages.allBridges}</a></div></div></section></main>`;
}

const note = (t: string, w: string) =>
  `<div class="push"><img src="/icons/BridgeUp-Logo-2-120.webp" alt="" width="40" height="40"><div><b>Glendale Ave.</b><p>${t}</p></div><time>${w}</time></div>`;

const crossings = (c: Ctx, title: string, list: Ctx["bridges"]) =>
  `<nav aria-label="${attr(title)}">${list
    .flatMap((b) => (b.spans ?? [{ id: b.id, label: "" }]).map((s) => ({ b, ...s })))
    .map(
      ({ b, id, label }) =>
        `<a href="${c.p(b.path)}" data-line="${id}"><img class="sk" src="/icons/status.unknown-light.svg" alt="" width="30" height="30"><span>${b.name}${
          label ? `<em>${label}</em>` : ""
        }</span><small><span class="sk">${c.L.checking}</span></small></a>`
    )
    .join("")}</nav>`;

export function homePage(c: Ctx) {
  const { M, L, p } = c;
  const F = M.features;
  const gl = c.bridges.find((b) => b.slug === "glendale-ave");
  const at = (hour: number, minute: number) =>
    new Intl.DateTimeFormat(c.locale === "en" ? "en-US" : c.locale === "fr" ? "fr-CA" : "es-419", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(Date.UTC(2026, 0, 1, hour, minute));
  const own = (name: string) => (c.locale === "en" ? name : `${name}-${c.locale}`);
  const warn = gl && gl.warn && gl.whi ? fill(L.pushClosingSoonIn, { lo: gl.wlo, hi: gl.whi }) : L.pushClosingSoon;
  const closed = gl ? fill(L.pushClosedOpensIn, { lo: gl.lo, hi: gl.hi }) : L.pushClosedOpensIn;
  return `<main id="main" class="front">
  <div class="film" id="film"><script>if(matchMedia('(max-width: 820px), (max-height: 520px) and (pointer: coarse)').matches&&!/\\/canal\\/?$/.test(location.pathname))document.body.classList.add('mapless');else try{if(sessionStorage.getItem('reel')&&/reload|back/.test(performance.getEntriesByType('navigation')[0].type))document.getElementById('film').classList.add('long')}catch(e){}</script>
    <div class="stage" id="stage"${backdrop("poster glendale-ave")}>
      ${still("glendale-ave", "phone", Object.fromEntries(welland(c).map((b) => [b.id, b.slug])))}
      <canvas id="view" aria-hidden="true"></canvas>
      <p class="caption one">${L.captionOne}</p>
      <p class="caption two">${L.captionTwo}</p>
      <div id="labels" aria-hidden="true"></div>
      <section class="hero" id="hero">
        <div class="say"><h1>${L.heroH1.replace("<br>", " ")}</h1></div>
        <div class="now" id="now"><div class="pick"><label><span class="sr">${L.chooseBridge}</span><select id="pick"></select></label><button id="nearest" type="button">${L.nearMe}</button></div><div class="answer" id="answer" aria-live="polite"><div class="state"><img class="sk" src="/icons/status.unknown-light.svg" alt="" width="44" height="44"><strong class="sk">${L.checking}</strong></div><p class="range"><span class="sk" aria-hidden="true">${L.skSince}</span></p><div class="nowfoot" aria-hidden="true"><span class="when sk">${L.skUpdated}</span></div></div></div>
        <div class="more"><div class="actions"><a class="solid ios" href="${APP}">${APPLE}${L.getFreeApp}</a>${betaOpen(c, "solid", L.beta.button)}<a class="cue" href="#bridges"><i aria-hidden="true"></i>${L.seeEveryBridge}</a></div><a class="slowly" href="${p("/bridges")}">${L.runningSlowly}</a></div>
      </section>
    </div>
  </div>
  <div class="sheet">
  <section class="crossings" id="bridges"><div><header><h2>${L.wellandCanal}</h2><p data-fresh role="status"><span class="sk">${M.liveEngine.connecting}</span></p></header>${crossings(c, L.wellandCanal, welland(c))}</div><div><header><h2>${L.nearMontreal}</h2><p data-fresh><span class="sk">${M.liveEngine.connecting}</span></p></header>${crossings(c, L.nearMontreal, c.bridges.filter((b) => !b.no))}</div></section>
    <section class="band before"><div class="wrap split"><div class="stay"><h2 class="big rise">${F.smartTracking.rightBox.title}</h2><p class="lead rise"><span class="pitch">${L.heroPitch}</span> ${L.pitchFree}</p>
      <div class="defs rise" style="margin-top:clamp(36px,4vw,60px)"><div><b>${L.defShutTitle}</b><span>${L.defShutBody}</span></div><div><b>${L.defCloseTitle}</b><span>${L.defCloseBody}</span></div><div><b>${L.defShipTitle}</b><span>${L.defShipBody}</span></div></div></div>
      ${turningPhone(own("phone"), F.smartTracking.detailClosedAlt)}</div></section>
  </div>
  <section class="drive"><div class="shot" style="--at:60% 50%;--at-tall:53% 50%">${LIGHTS.map(
    (l) => `<picture data-l="${l}"${preview("road", l)}><source media="(max-width: 820px) and (orientation: portrait)" srcset="/shots/road-tall-${l}.avif"><img src="/shots/road-wide-${l}.avif" alt="" loading="lazy" decoding="async"></picture>`
  ).join("")}</div>${device(own("car2"), 2600, 1300, F.smartTracking.carPlayMapAlt, { width: 4212, sizes: "(max-width: 820px) 182vw, max(100vw, 188vh)" })}<div class="say"><h2 class="big">${F.smartTracking.leftBox.title}</h2><p class="lead">${F.smartTracking.leftBox.description}</p></div></section>
  <div class="sheet after">
    <section class="band"><div class="wrap split"><h2 class="big rise">${L.reopensTitle}</h2><p class="lead rise">${L.reopensLead}</p></div>
      <div class="wrap"><div class="scene"><div class="shot">${LIGHTS.map(
        (l) => `<picture data-l="${l}"${preview("scene-glendale", l)}><source media="(min-width: 821px)" srcset="/shots/scene-glendale-${l}-large.avif"><img src="/shots/scene-glendale-${l}.avif" alt="" loading="lazy" decoding="async"></picture>`
      ).join("")}${LIGHTS.map(
        (l) =>
          `<video data-l="${l}" muted loop playsinline disablepictureinpicture preload="none" aria-hidden="true"><source media="(min-width: 821px)" src="/shots/scene-glendale-${l}-large.av1.mp4" type='video/mp4; codecs="av01.0.12M.08"'><source media="(min-width: 821px)" src="/shots/scene-glendale-${l}-large.hevc.mp4" type='video/mp4; codecs="hvc1"'><source src="/shots/scene-glendale-${l}.av1.mp4" type='video/mp4; codecs="av01.0.08M.08"'><source src="/shots/scene-glendale-${l}.hevc.mp4" type='video/mp4; codecs="hvc1"'></video>`
      ).join("")}</div><div class="pushes">${note(warn, at(13, 2))}${note(closed, at(13, 24))}${note(L.pushOpen, at(13, 37))}</div><p class="eg">${L.exampleAlerts}</p></div></div></section>
    <section class="band tint"><div class="wrap"><div class="split"><h2 class="big rise">${F.builtForDrivers.heading}</h2><p class="lead rise">${F.builtForDrivers.description}</p></div></div>${device(
      own("family3"),
      2400,
      1200,
      L.familyAlt,
      { width: 3840, sizes: "min(100vw, 1840px)", small: 1200 }
    )}
      <div class="wrap"><div class="three"><div class="rise"><b>${L.widgetsTitle}</b><p>${L.widgetsBody}</p></div><div class="rise"><b>${L.lockTitle}</b><p>${L.lockBody}</p></div><div class="rise"><b>${L.controlTitle}</b><p>${L.controlBody}</p></div></div></div></section>
    <section class="band"><div class="wrap"><div class="split" style="margin-bottom:clamp(36px,5vw,72px)"><h2 class="big rise">${F.coverageArea.heading}</h2><p class="lead rise">${L.builtFor}</p></div><div class="places">${REGION_PAGE_ORDER.map(
      (r) =>
        `<a class="rise" href="${p(`/bridges/${r}`)}"><b>${regionName(c, r)}</b><span data-tally="${ids(inRegion(c, r))}"><span class="sk">${L.checkingLive}</span></span></a>`
    ).join("")}<a class="rise" href="${p("/bridges?region=kahnawake")}"><b>Kahnawake</b><span>${L.kahnawakeNote}</span></a></div><div class="acts"><a class="line" href="${p("/bridges/list")}">${M.bridgePages.allBridges}</a></div></div></section>
  </div>
  ${closing(c)}
</main>`;
}
