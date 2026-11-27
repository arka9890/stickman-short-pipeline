// generate-stills.mjs v2 — QA fix: new-files-only + strict status + MD5 uniqueness
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, statSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";

const [, , projectDir, ...nums] = process.argv;
if (!projectDir || nums.length === 0) {
  console.error("usage: node generate-stills.mjs <projectDir> <still# ...>");
  process.exit(1);
}
const stillsDir = path.join(projectDir, "stills");
const outDir = path.join(projectDir, "gflow-out");
mkdirSync(outDir, { recursive: true });
const { stills, fullPrompt } = await import(pathToFileURL(path.join(stillsDir, "prompts.mjs")));

const which = spawnSync("gflow", ["--version"], { encoding: "utf8" });
if (which.status !== 0) { console.error("FATAL: gflow not on PATH (hard rule: stop)"); process.exit(2); }
console.log("gflow:", (which.stdout || "").trim());

const md5 = (p) => createHash("md5").update(readFileSync(p)).digest("hex");

function listImages(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(jpe?g|png)$/i.test(e.name)) out.push({ p, t: statSync(p).mtimeMs });
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

// seed: hash semua still yang sudah ada (toleransi nol duplikat lintas-run)
const stillHashes = new Set();
for (const f of readdirSync(stillsDir)) {
  if (/^still_\d+\.jpe?g$/i.test(f)) stillHashes.add(md5(path.join(stillsDir, f)));
}
console.log("seed hashes:", stillHashes.size);

for (const n of nums) {
  const s = stills.find((x) => x.n === Number(n));
  if (!s) { console.error("no still #" + n); process.exit(1); }
  const dest = path.join(stillsDir, "still_" + String(s.n).padStart(2, "0") + ".jpg");
  if (existsSync(dest)) { console.log("#" + s.n + " exists, skip"); continue; }

  const before = new Set(listImages(outDir).map((x) => x.p));
  const prompt = fullPrompt(s);
  console.log("#" + s.n + " -> gflow image t2i (9:16): \"" + s.desc.slice(0, 70) + "...\"");
  const r = spawnSync("gflow", ["image", "t2i", prompt, "--aspect", "9:16"], {
    encoding: "utf8",
    env: { ...process.env, GFLOW_CLI_OUTPUT_DIR: outDir },
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 240000,
  });
  const log = (r.stdout || "") + (r.stderr || "");
  const fresh = listImages(outDir).filter((x) => !before.has(x.p)).sort((a, b) => b.t - a.t);

  if (r.status !== 0) {
    console.error("==== GFLOW FAILED #" + s.n + " (exit " + r.status + ") FULL LOG ====");
    console.error(log || "(no output)");
    console.error("HARD RULE: stop — no silent fallback.");
    process.exit(3);
  }
  if (fresh.length === 0) {
    console.error("==== #" + s.n + ": exit 0 tapi TIDAK ADA gambar baru — FULL LOG ====");
    console.error(log || "(no output)");
    process.exit(4);
  }
  const h = md5(fresh[0].p);
  if (stillHashes.has(h)) {
    console.error("==== #" + s.n + ": DUPLICATE (md5 " + h + ") — refuse copy ====");
    process.exit(5);
  }
  copyFileSync(fresh[0].p, dest);
  stillHashes.add(h);
  console.log("#" + s.n + " OK -> " + dest + " (" + statSync(dest).size + "B, md5 " + h.slice(0, 8) + ")");
}
console.log("DONE");
