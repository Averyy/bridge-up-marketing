import { readdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const shots = new URL("../../public/shots/", import.meta.url).pathname;
const out = {};
for (const file of readdirSync(shots).sort()) {
  const m = /^(about|bow|cross|lake|pricing|road|support|welland)-(tall|wide)-(day|golden|night)\.avif$/.exec(file) ?? /^(scene-glendale)()-(day|golden|night)\.avif$/.exec(file);
  if (!m) continue;
  const tiny = await sharp(shots + file).resize(m[2] === "tall" || !m[2] ? 20 : 36).blur(0.6).webp({ quality: 40, smartSubsample: true }).toBuffer();
  ((out[m[1]] ??= {})[m[3]] ??= {})[m[2] || "wide"] = tiny.toString("base64");
}
writeFileSync(new URL("../../src/canal/previews.json", import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
console.log(Object.keys(out).join(", "), JSON.stringify(out).length, "bytes");
