/** สร้างลายเส้นเลียนแบบมือคน: เอียง บี้ สั่น เริ่มคนละจุด ปิดไม่สนิท */
import { CLASSES, PENTAGRAM, resample, shapePoint, type ClassName, type Pt } from './shapes.ts';

export function rng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function synth(cls: ClassName, r: () => number): Pt[] {
  const N = 90, u = (a: number, b: number) => a + (b - a) * r();
  let pts: Pt[];
  if (cls === 'other') {
    const kind = Math.floor(r() * 6);
    if (kind === 0) { const b = u(-0.35, 0.35); pts = Array.from({ length: N }, (_, i) => { const t = i / (N - 1); return { x: t * 2 - 1, y: b * Math.sin(t * Math.PI) }; }); }
    else if (kind === 1) { const n = 3 + Math.floor(r() * 5); pts = resample(Array.from({ length: n + 1 }, (_, i) => ({ x: (i / n) * 2 - 1, y: (i % 2 ? 1 : -1) * u(0.25, 0.8) })), N); }
    else if (kind === 2) { const n = u(1.7, 3.2); pts = Array.from({ length: N }, (_, i) => { const t = i / (N - 1), a = t * n * Math.PI * 2; return { x: Math.cos(a) * (0.08 + t), y: Math.sin(a) * (0.08 + t) }; }); }
    else if (kind === 3) { const f = [1, 2, 3].map(() => [u(-1, 1), u(-1, 1), u(0, 6.3), u(0, 6.3)]); pts = Array.from({ length: N }, (_, i) => { const t = (i / N) * 6.28; let x = 0, y = 0; f.forEach(([a, b, p, q], k) => { x += (a * Math.sin((k + 1) * t + p)); y += (b * Math.sin((k + 1) * t + q)); }); return { x, y }; }); }
    else if (kind === 4) { const a = u(0.3, 0.62); pts = Array.from({ length: N }, (_, i) => { const t = (i / N) * 6.28 * a; return { x: Math.cos(t), y: Math.sin(t) }; }); }
    else { const c = u(-0.6, 0.6); pts = resample([{ x: -1, y: u(-1, 1) }, { x: c, y: u(-1, 1) }, { x: 1, y: u(-1, 1) }], N); }
  } else {
    const start = cls === 'infinity' || cls === 'circle' ? r() : (r() < 0.6 ? 0 : r()), dir = r() < 0.5 ? 1 : -1, span = u(0.92, 1.07);
    const penta = cls === 'star' && r() < 0.6;
    pts = Array.from({ length: N }, (_, i) => {
      const t = (((start + dir * (i / (N - 1)) * span) % 1) + 1) % 1;
      if (!penta) return shapePoint(cls, t);
      const k = t * 5, a = PENTAGRAM[Math.floor(k) % 5], b = PENTAGRAM[(Math.floor(k) + 1) % 5], f = k % 1;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    });
  }
  const full = cls === 'infinity' || cls === 'circle' || cls === 'triangle' || cls === 'other';
  const rot = full ? u(-Math.PI, Math.PI) : u(-0.42, 0.42), sx = u(0.72, 1.3), sh = u(-0.18, 0.18), c = Math.cos(rot), s = Math.sin(rot);
  const wob = [1, 2, 3, 5].map((f) => ({ f, a: u(0, 0.075) / Math.sqrt(f), p: u(0, 6.3), q: u(0, 6.3) })), jit = u(0, 0.022);
  return pts.map((p, i) => {
    const t = (i / N) * 6.28; let x = p.x * sx + p.y * sh, y = p.y;
    [x, y] = [x * c - y * s, x * s + y * c];
    for (const w of wob) { x += w.a * Math.sin(w.f * t + w.p); y += w.a * Math.sin(w.f * t + w.q); }
    return { x: x + (r() - 0.5) * jit, y: y + (r() - 0.5) * jit };
  });
}

export function dataset(n: number, seed: number) {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => { const y = i % CLASSES.length; return { y, stroke: synth(CLASSES[y], r) }; });
}
