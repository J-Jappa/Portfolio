// Which images get the hairline frame. Photos (JPEG/WebP) sit bare at
// 3 px corners; screenshots, CAD renders, drawings and UI captures are
// usually PNG, GIF or SVG with white or pale backgrounds, so they keep a
// hairline that holds their edge in light mode. Pass `framed` on an image
// to override either way.
export function isFramed(src: string, framed?: boolean): boolean {
  if (typeof framed === "boolean") return framed;
  return /\.(png|gif|svg)(\?|#|$)/i.test(src);
}
