// Light and tilt for the glass prism (src/components/GlassPrism.astro).
// The colour only comes on when the pointer is right on the mark (about
// 0.75 of its width from the centre), or when a phone tilts. Mono at rest.

export function mountGlassPrism(el: HTMLElement): () => void {
  let reduce = false;
  try {
    reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    reduce = false;
  }
  let px: number | null = null;
  let py: number | null = null;
  let tg: number | null = null;
  let tb: number | null = null;
  const c = { rx: 0, ry: 0, s: 0, i: 0 };
  const last: Record<string, number> = {};
  const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

  const onMove = (e: PointerEvent) => {
    px = e.clientX;
    py = e.clientY;
  };
  const onLeave = () => {
    px = null;
    py = null;
  };
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.gamma != null) {
      tg = e.gamma;
      tb = e.beta;
    }
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  // iOS asks for permission first; there the mark simply stays mono.
  const DOE = window.DeviceOrientationEvent as unknown as {
    requestPermission?: unknown;
  };
  const tilt = !!DOE && typeof DOE.requestPermission !== "function";
  if (tilt) window.addEventListener("deviceorientation", onTilt);

  let raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (!el.isConnected) return;
    let tx = 0,
      ty = 0,
      I = 0;
    if (tg != null) {
      tx = cl(tg / 20, -1, 1);
      ty = cl(((tb ?? 45) - 45) / 25, -1, 1);
      I = cl((Math.abs(tg) - 4) / 16, 0, 1);
    } else if (px != null && py != null) {
      const r = el.getBoundingClientRect();
      const vx = px - (r.left + r.width / 2),
        vy = py - (r.top + r.height / 2);
      const d = Math.hypot(vx, vy),
        R = Math.max(60, r.width * 0.75);
      const near = cl(1 - d / (R * 3), 0, 1);
      tx = cl(vx / R, -1, 1) * near;
      ty = cl(vy / R, -1, 1) * near;
      const q = cl(1.25 * (1 - d / R), 0, 1);
      I = q * q * (3 - 2 * q);
    }
    const k = reduce ? 1 : 0.18;
    c.rx += (tx * 6 - c.rx) * k;
    c.ry += (-ty * 6 - c.ry) * k;
    c.s += (tx - c.s) * k;
    c.i += (I - c.i) * k;
    const pos = [-0.65, 0, 0.65];
    const v: Record<string, number> = { "--rx": c.rx, "--ry": c.ry };
    for (let j = 0; j < 3; j++) {
      const l =
        c.i < 0.004
          ? 0
          : c.i * (0.6 + 0.4 * Math.max(0, 1 - Math.abs(c.s - pos[j]) * 0.9));
      v["--l" + j] = l;
      v["--l" + (j + 3)] = l * 0.45;
    }
    for (const key in v) {
      const val = Math.round(v[key] * 1000) / 1000;
      if (last[key] !== val) {
        last[key] = val;
        el.style.setProperty(key, String(val));
      }
    }
  };
  raf = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", onMove);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    if (tilt) window.removeEventListener("deviceorientation", onTilt);
  };
}
