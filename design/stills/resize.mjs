import { createRequire } from "node:module";
const [repo, src, out, w] = process.argv.slice(2);
const sharp = createRequire(repo + "/package.json")("sharp");
await sharp(src).resize({ width: Number(w) }).png({ compressionLevel: 1 }).toFile(out);
