// Responsive sources for a content image, from the copies that
// scripts/gen-images.mjs writes to public/opt. Falls back to the original
// file when an image has no copies yet (a brand new photo in dev, say).
type Entry = { w: number; h: number; base: string; widths: number[] };

// Glob rather than import, so a missing manifest (fresh clone before the
// first build) degrades to originals instead of failing the build
const found = import.meta.glob<{ default: Record<string, Entry> }>("/src/data/images.json", { eager: true });
const manifest: Record<string, Entry> = Object.values(found)[0]?.default ?? {};

export type Responsive = {
  src: string;
  srcset?: string;
  width?: number;
  height?: number;
  /** Largest copy, for the lightbox */
  large: string;
  /** Smallest copy, for thumbnails */
  small: string;
};

export function responsive(src: string): Responsive {
  const m = manifest[src];
  if (!m) return { src, large: src, small: src };
  const url = (w: number) => `${m.base}-${w}.webp`;
  const mid = m.widths.find(w => w >= 1280) ?? m.widths[m.widths.length - 1];
  return {
    src: url(mid),
    srcset: m.widths.map(w => `${url(w)} ${w}w`).join(", "),
    width: m.w,
    height: m.h,
    large: url(m.widths[m.widths.length - 1]),
    small: url(m.widths[0]),
  };
}
