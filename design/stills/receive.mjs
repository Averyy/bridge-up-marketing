import fs from "node:fs";
import http from "node:http";

const dir = process.argv[2] ?? "/tmp/stills";
const port = Number(process.argv[3] ?? 4175);
fs.mkdirSync(dir, { recursive: true });
http
  .createServer((req, res) => {
    const name = decodeURIComponent(req.url.slice(1)).replace(/[^a-z0-9._-]/gi, "");
    const parts = [];
    req.on("data", (c) => parts.push(c));
    req.on("end", () => {
      if (name) fs.writeFileSync(`${dir}/${name}`, Buffer.concat(parts));
      res.end(name ? "ok" : "no name");
    });
  })
  .listen(port, "127.0.0.1", () => console.log(`saving to ${dir} on ${port}`));
