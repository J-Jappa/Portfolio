// Drops image files from dist/_astro that no page links to.
//
// Astro writes the original of every image it optimises into dist/_astro,
// even when only the resized WebP copies are used. For the film photos that
// is about 1 GB of full-size scans (TIFFs included) and stray copies, which
// pushes the Pages artifact past its 1 GB limit and makes deploys crawl.
// This runs after `astro build`: it gathers every /_astro/ file named in
// the built HTML, CSS, JS and JSON, and deletes the images nobody names.
//
//   node scripts/prune-dist.mjs          (runs as part of `npm run build`)
import { readFileSync, readdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";

const DIST = path.resolve("dist");
const ASSETS = path.join(DIST, "_astro");
const TEXT = /\.(html|css|js|mjs|json|xml|txt|webmanifest|svg)$/i;
const IMAGE = /\.(jpe?g|png|tiff?|webp|avif|gif)$/i;

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const decode = s => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

// Every name that appears after /_astro/ anywhere in the built text
const used = new Set();
const ref = /_astro\/([^"'`\s)<>,\\]+)/g;
for (const file of walk(DIST)) {
  if (!TEXT.test(file)) continue;
  const text = readFileSync(file, "utf8").replaceAll("&amp;", "&");
  for (const m of text.matchAll(ref)) {
    const name = m[1].split(/[?#]/)[0];
    used.add(name);
    used.add(decode(name));
  }
}

let removed = 0;
let bytes = 0;
for (const name of readdirSync(ASSETS)) {
  if (!IMAGE.test(name) || used.has(name)) continue;
  const p = path.join(ASSETS, name);
  bytes += statSync(p).size;
  unlinkSync(p);
  removed++;
}
console.log(
  `prune-dist: removed ${removed} unused images (${(bytes / 1e6).toFixed(0)} MB)`
);
