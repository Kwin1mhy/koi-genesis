/**
 * จำแนกรูปที่ผู้ใช้วาด: เส้น -> ภาพ 20x20 -> โครงข่ายประสาท 2 ชั้น ไม่พึ่งไลบรารี ML
 * ใช้โค้ดแปลงภาพตัวเดียวกันทั้งตอนเทรนและตอนใช้งานจริง ผลจึงตรงกัน
 */
import { CLASSES, resample, type ClassName, type Pt } from './shapes.ts';

export const GRID = 20;
export const INPUT = GRID * GRID;
export interface Model { hidden: number; w1: Float32Array; b1: Float32Array; w2: Float32Array; b2: Float32Array }
export interface Packed { hidden: number; s1: number; s2: number; w1: string; b1: number[]; w2: string; b2: number[]; metrics: Metrics }
export interface Metrics { trainSize: number; testSize: number; accuracy: number; confusion: number[][] }
export interface Prediction { name: ClassName; prob: number; probs: number[]; image: Float32Array }

/** ย้ายเข้ากลาง ปรับขนาดโดยรักษาสัดส่วน แล้ววาดเป็นภาพขาวดำแบบขอบนุ่ม */
export function rasterize(stroke: Pt[]): Float32Array {
  const pts = resample(stroke, 96), img = new Float32Array(INPUT);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const k = (GRID - 4) / (Math.max(x1 - x0, y1 - y0) || 1), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  for (const p of pts) {
    const x = (p.x - mx) * k + GRID / 2 - 0.5, y = (p.y - my) * k + GRID / 2 - 0.5;
    for (let j = Math.max(0, Math.floor(y) - 1); j <= Math.min(GRID - 1, Math.floor(y) + 2); j++)
      for (let i = Math.max(0, Math.floor(x) - 1); i <= Math.min(GRID - 1, Math.floor(x) + 2); i++) {
        const v = Math.max(0, 1 - Math.hypot(i - x, j - y) / 1.5), o = j * GRID + i;
        if (v > img[o]) img[o] = v;
      }
  }
  return img;
}

export function forward(m: Model, x: Float32Array, h = new Float32Array(m.hidden)): number[] {
  const { hidden, w1, b1, w2, b2 } = m, C = CLASSES.length;
  h.set(b1);
  for (let i = 0; i < INPUT; i++) { const v = x[i]; if (v) for (let j = 0; j < hidden; j++) h[j] += v * w1[i * hidden + j]; }
  for (let j = 0; j < hidden; j++) if (h[j] < 0) h[j] = 0;
  const z = Array.from({ length: C }, (_, c) => { let s = b2[c]; for (let j = 0; j < hidden; j++) s += h[j] * w2[j * C + c]; return s; });
  const max = Math.max(...z), e = z.map((v) => Math.exp(v - max)), sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

export function unpack(p: Packed): Model {
  const dec = (s: string, k: number) => { const b = atob(s), o = new Float32Array(b.length); for (let i = 0; i < b.length; i++) o[i] = ((b.charCodeAt(i) << 24) >> 24) * k; return o; };
  return { hidden: p.hidden, w1: dec(p.w1, p.s1), b1: Float32Array.from(p.b1), w2: dec(p.w2, p.s2), b2: Float32Array.from(p.b2) };
}

export function classify(m: Model, stroke: Pt[]): Prediction {
  const image = rasterize(stroke), probs = forward(m, image), i = probs.indexOf(Math.max(...probs));
  return { name: CLASSES[i], prob: probs[i], probs, image };
}
