import { jsonLdHtml } from "@/lib/seo";
import { API_BASE_URL, WS_URL } from "@/lib/config";
import { CanalRuntime } from "./CanalRuntime";
import { Ctx, SUN_SCRIPT, footer, header } from "./content";

interface Props {
  c: Ctx;
  path: string;
  html?: string;
  cls?: string;
  bridge?: string;
  stage?: boolean;
  early?: boolean;
  graph?: string;
  children?: React.ReactNode;
}

const EARLY = `window.__api={rest:${JSON.stringify(API_BASE_URL)},ws:${JSON.stringify(WS_URL)}};if(!/[?&]feed=recorded/.test(location.search)){var g=function(n){var o={cache:"no-store"};try{o.signal=AbortSignal.timeout(9000)}catch(e){}var p=fetch(${JSON.stringify(API_BASE_URL)}+"/"+n,o);p.catch(function(){});return p};window.__early={t:Date.now(),bridges:g("bridges"),boats:g("boats")}}`;

const ANDROID = `(function(n){if(!/bot|crawl|spider/i.test(n.userAgent)&&(/Android/i.test(n.userAgent)||(n.userAgentData&&n.userAgentData.platform==="Android")))document.documentElement.classList.add("android")})(navigator);`;

export function CanalShell({ c, path, html, cls = "", bridge, stage = false, early = false, graph, children }: Props) {
  const boot = `${EARLY};${c.beta ? ANDROID : ""}${cls ? `document.body.classList.add(${cls
    .split(/\s+/)
    .filter(Boolean)
    .map((k) => JSON.stringify(k))
    .join(",")});` : ""}${bridge ? `document.body.dataset.bridge=${JSON.stringify(bridge)};` : ""}${SUN_SCRIPT}`;
  return (
    <>
      <link rel="preload" href="/fonts/geist-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      <script dangerouslySetInnerHTML={{ __html: boot }} />
      <script type="application/json" id="live-engine" dangerouslySetInnerHTML={{ __html: jsonLdHtml(c.M.liveEngine) }} />
      {graph ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: graph }} /> : null}
      <div style={{ display: "contents" }} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: header(c, path) }} />
      {html ? <div style={{ display: "contents" }} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} /> : children}
      <div style={{ display: "contents" }} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: footer(c, path) }} />
      <CanalRuntime stage={stage} early={early} />
    </>
  );
}
