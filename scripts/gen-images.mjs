// Responsive copies of every content image in public/images.
//
// The originals stay untouched (some are 5 MB camera JPEGs). For each one
// this writes WebP versions at a few widths to public/opt/, and records the
// size and widths in src/data/images.json, which the image components read
// to build `srcset`. Browsers then download a copy sized for the screen
// instead of the original, and the lightbox opens a 2000 px copy.
//
// Incremental: a source is only re-encoded when its contents change (the
// output name carries a hash of the source bytes), and copies that no
// source points at any more are deleted. Commit public/opt and the JSON
// like public/thumbs, so the deploy build has nothing to do.
//
//   node scripts/gen-images.mjs          (also runs before `npm run build`)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "public/images");
const OUT_DIR = path.join(ROOT, "public/opt");
const MANIFEST = path.join(ROOT, "src/data/images.json");
const WIDTHS = [640, 1280, 2000];
const EXT = /\.(jpe?g|png)$/i;

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : EXT.test(name) ? [p] : [];
  });
}

const slug = s =>
  s
    .toLowerCase()
    .replace(/\.[a-z]+$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(path.dirname(MANIFEST), { recursive: true });

const manifest = {};
const keep = new Set();
let made = 0;
const t0 = Date.now();

for (const file of walk(SRC_DIR).sort()) {
  const url = "/" + path.relative(path.join(ROOT, "public"), file).split(path.sep).join("/");
  const buf = readFileSync(file);
  const hash = createHash("md5").update(buf).digest("hex").slice(0, 8);
  const base = `${slug(path.basename(file))}-${hash}`;
  // Orientation from EXIF is applied, so width/height match what is shown
  const meta = await sharp(buf).rotate().metadata();
  const rotated = (meta.orientation ?? 1) >= 5;
  const w = rotated ? meta.height : meta.width;
  const h = rotated ? meta.width : meta.height;
  if (!w || !h) continue;

  // Never upscale: widths above the original collapse to the original
  const widths = [...new Set(WIDTHS.map(x => Math.min(x, w)))].sort((a, b) => a - b);
  const png = /\.png$/i.test(file);
  for (const width of widths) {
    const name = `${base}-${width}.webp`;
    keep.add(name);
    const out = path.join(OUT_DIR, name);
    if (existsSync(out)) continue;
    await sharp(buf)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      // Screenshots and drawings keep crisp edges; photos compress harder
      .webp(png ? { quality: 88, smartSubsample: true } : { quality: 78, smartSubsample: true })
      .toFile(out);
    made++;
  }
  manifest[url] = { w, h, base: `/opt/${base}`, widths };
}

// Drop copies nothing points at any more
let removed = 0;
for (const name of readdirSync(OUT_DIR)) {
  if (!keep.has(name)) {
    unlinkSync(path.join(OUT_DIR, name));
    removed++;
  }
}

const json = JSON.stringify(manifest, null, 1) + "\n";
if (!existsSync(MANIFEST) || readFileSync(MANIFEST, "utf8") !== json) writeFileSync(MANIFEST, json);
console.log(
  `gen-images: ${Object.keys(manifest).length} images, ${made} new copies, ${removed} removed (${((Date.now() - t0) / 1000).toFixed(1)} s)`
);
