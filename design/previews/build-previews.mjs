import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

const shots = new URL("../../public/shots/", import.meta.url).pathname;
const stills = new URL("../../public/stills/", import.meta.url).pathname;
const posters = new URL("../../public/posters/", import.meta.url).pathname;
const small = async (file, tall) => (await sharp(file).resize(tall ? 20 : 36).blur(0.6).webp({ quality: 40, smartSubsample: true }).toBuffer()).toString("base64");
const work = mkdtempSync(join(tmpdir(), "previews-"));
const decoded = (file) => { const png = join(work, "still.png"); execFileSync("avifdec", [file, png], { stdio: "ignore" }); return png; };
const out = {};
for (const file of readdirSync(shots).sort()) {
  const m = /^(about|bow|cross|lake|pricing|road|support|welland)-(tall|wide)-(day|golden|night)\.avif$/.exec(file) ?? /^(scene-glendale)()-(day|golden|night)\.avif$/.exec(file);
  if (!m) continue;
  ((out[m[1]] ??= {})[m[3]] ??= {})[m[2] || "wide"] = await small(shots + file, m[2] !== "wide");
}
for (const file of readdirSync(stills).sort()) {
  const m = /^(.+)-down-(day|golden|night)-(?:(wide)-1512|(tall)-780)-\d+\.avif$/.exec(file);
  if (m) ((out[`still ${m[1]}`] ??= {})[m[2]] ??= {})[m[3] ?? m[4]] = await small(decoded(stills + file), !!m[4]);
}
for (const light of ["day", "golden", "night"]) (out["poster glendale-ave"] ??= {})[light] = { wide: await small(`${posters}glendale-ave-${light}-wide.webp`, false), tall: await small(`${posters}glendale-ave-${light}-phone.webp`, true) };
rmSync(work, { recursive: true });
writeFileSync(new URL("../../src/canal/previews.json", import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
console.log(Object.keys(out).join(", "), JSON.stringify(out).length, "bytes");
