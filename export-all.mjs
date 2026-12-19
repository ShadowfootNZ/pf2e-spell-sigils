#!/usr/bin/env node
// Makes every spell's sigil as a transparent WebM in full colour, the video the Export panel saves as WebM
// in dark mode with its background left out: the sigil drawn from blank at its base rank, the glow flash,
// then two seconds settled, 720 px square. Spells are shared among several headless Chromes, each drawing
// one at a time. A spell whose file is already in the folder is skipped, so an interrupted run carries on
// where it stopped. After a change that redraws sigils, delete the folder, or the old files stay.
//
// Usage: node export-all.mjs [--jobs N] [--out DIR] [--only slug,slug,...]
//   --jobs  how many browsers draw at once; default half the CPU cores
//   --out   where the files go; default exports/webm, which git ignores
//   --only  just these spells

import http from "node:http";
import os from "node:os";
import { readFile, writeFile, rename, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import puppeteer from "puppeteer";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({ options: {
  jobs: { type: "string", default: String(Math.max(1, Math.floor(os.availableParallelism() / 2))) },
  out: { type: "string" },
  only: { type: "string" },
} });
const OUT = path.resolve(args.out || path.join(ROOT, "exports", "webm"));
const JOBS = Math.max(1, Number(args.jobs) || 1);
const RELOAD_EVERY = 40; // a fresh page now and then keeps each browser's memory flat
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".ico": "image/x-icon", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const file = path.join(ROOT, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
  if (!file.startsWith(ROOT + path.sep) || !existsSync(file)){ res.writeHead(404).end(); return; }
  try {
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" }).end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

const spells = JSON.parse(await readFile(path.join(ROOT, "data", "spells.json"), "utf8"));
let slugs = spells.map(s => s.slug);
if (args.only){
  const wanted = args.only.split(",").map(s => s.trim()).filter(Boolean);
  const unknown = wanted.filter(s => !slugs.includes(s));
  if (unknown.length){ console.error(`No such spell: ${unknown.join(", ")}`); process.exit(1); }
  slugs = wanted;
}
await mkdir(OUT, { recursive: true });
const present = new Set((await readdir(OUT)).filter(f => f.endsWith(".webm")).map(f => f.slice(0, -5)));
const queue = slugs.filter(s => !present.has(s));
console.log(`${queue.length} of ${slugs.length} sigils to make, ${Math.max(1, Math.min(JOBS, queue.length))} at a time, into ${path.relative(process.cwd(), OUT) || "."}` +
  (slugs.length > queue.length ? ` (${slugs.length - queue.length} already there)` : "") + ".");

// runs in the page: makes the spell's transparent WebM and returns it as base64
async function makeOne(slug){
  showSpell(SPELLS.find(s => s.slug === slug));
  const blob = await makeAnimation("webm", { ground: false });
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const started = Date.now(), total = queue.length, failures = [];
let finished = 0, bytes = 0;
const clock = ms => { const s = Math.round(ms / 1000); return s >= 3600 ? `${Math.floor(s / 3600)}h${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}m` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`; };

// one browser with one page, so its page is always in front: headless Chrome on Linux draws no frames for
// a page that isn't
async function worker(){
  const browser = await puppeteer.launch({ headless: true });
  let page = null, sincePage = 0;
  const open = async () => {
    if (page) await page.close().catch(() => {});
    page = await browser.newPage();
    page.on("pageerror", e => console.error(`  page error: ${e}`));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForFunction(() => typeof SPELLS !== "undefined" && SPELLS.length > 0 && typeof makeAnimation === "function");
    await page.evaluate(`window.__makeOne = ${makeOne}`);
    sincePage = 0;
  };
  try {
    while (queue.length){
      const slug = queue.shift();
      const t = Date.now();
      try {
        if (!page || sincePage >= RELOAD_EVERY) await open();
        sincePage++;
        const data = Buffer.from(await page.evaluate(s => window.__makeOne(s), slug), "base64");
        const file = path.join(OUT, `${slug}.webm`);
        await writeFile(file + ".part", data);
        await rename(file + ".part", file);
        bytes += data.length;
        finished++;
        const eta = (Date.now() - started) / finished * (total - finished - failures.length);
        console.log(`[${String(finished + failures.length).padStart(String(total).length)}/${total}] ${slug}  ` +
          `${((Date.now() - t) / 1000).toFixed(1)}s ${(data.length / 1e6).toFixed(1)} MB  ETA ${clock(eta)}`);
      } catch (e){
        failures.push(slug);
        console.error(`[failed] ${slug}: ${e.message || e}`);
        page = await page?.close().then(() => null, () => null); // a fresh page for the next spell
      }
    }
  } finally {
    await browser.close();
  }
}

try {
  await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, worker));
} finally {
  server.close();
}
console.log(`Made ${finished} in ${clock(Date.now() - started)}, ${(bytes / 1e9).toFixed(2)} GB.` +
  (failures.length ? ` Failed (${failures.length}), run again to retry: ${failures.join(", ")}` : ""));
process.exit(failures.length ? 1 : 0);
