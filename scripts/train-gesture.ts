/** เทรนโมเดลจำแนกรูป เขียน backprop + Adam เอง: npm run train */
import { writeFileSync } from 'node:fs';
import { CLASSES } from '../src/ai/shapes.ts';
import { INPUT, forward, rasterize, unpack, type Model, type Packed } from '../src/ai/gesture.ts';
import { dataset, rng } from '../src/ai/synth.ts';

const H = 40, C = CLASSES.length, TRAIN = 18000, TEST = 3000, EPOCHS = 14, BATCH = 32;
const r = rng(1), prep = (d: ReturnType<typeof dataset>) => d.map((s) => ({ y: s.y, x: rasterize(s.stroke) }));
const train = prep(dataset(TRAIN, 11)), test = prep(dataset(TEST, 990099));

const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2831853 * r());
const P = [new Float32Array(INPUT * H).map(() => gauss() * 0.09), new Float32Array(H), new Float32Array(H * C).map(() => gauss() * 0.2), new Float32Array(C)];
const G = P.map((p) => new Float32Array(p.length)), M = P.map((p) => new Float32Array(p.length)), V = P.map((p) => new Float32Array(p.length));
const model: Model = { hidden: H, w1: P[0], b1: P[1], w2: P[2], b2: P[3] };
const h = new Float32Array(H), dh = new Float32Array(H);
let step = 0;
for (let ep = 0; ep < EPOCHS; ep++) {
  for (let i = train.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [train[i], train[j]] = [train[j], train[i]]; }
  let loss = 0;
  const lr = 0.002 * (1 - ep / EPOCHS) + 0.0001;
  for (let b = 0; b < train.length; b += BATCH) {
    const batch = train.slice(b, b + BATCH);
    G.forEach((g) => g.fill(0));
    for (const { x, y } of batch) {
      const p = forward(model, x, h); loss -= Math.log(p[y] + 1e-9); dh.fill(0);
      for (let c = 0; c < C; c++) { const e = p[c] - (c === y ? 1 : 0); G[3][c] += e; for (let j = 0; j < H; j++) { G[2][j * C + c] += e * h[j]; dh[j] += e * P[2][j * C + c]; } }
      for (let j = 0; j < H; j++) if (h[j] <= 0) dh[j] = 0; else G[1][j] += dh[j];
      for (let i = 0; i < INPUT; i++) if (x[i]) for (let j = 0; j < H; j++) G[0][i * H + j] += dh[j] * x[i];
    }
    step++;
    const c1 = 1 - 0.9 ** step, c2 = 1 - 0.999 ** step;
    P.forEach((p, k) => { for (let i = 0; i < p.length; i++) { const g = G[k][i] / batch.length + (k % 2 ? 0 : 1e-4 * p[i]); M[k][i] = 0.9 * M[k][i] + 0.1 * g; V[k][i] = 0.999 * V[k][i] + 0.001 * g * g; p[i] -= (lr * (M[k][i] / c1)) / (Math.sqrt(V[k][i] / c2) + 1e-8); } });
  }
  console.log(`epoch ${ep + 1} loss ${(loss / train.length).toFixed(4)}`);
}

// บีบน้ำหนักเป็น int8 แล้ววัดผลจากโมเดลที่บีบแล้ว คือตัวเดียวกับที่ใช้จริง
const pack = (w: Float32Array) => { const s = w.reduce((a, v) => Math.max(a, Math.abs(v)), 0) / 127; return { s, d: Buffer.from(Int8Array.from(w, (v) => Math.round(v / s)).buffer).toString('base64') }; };
const a = pack(P[0]), b = pack(P[2]), rd = (v: Float32Array) => [...v].map((x) => +x.toFixed(4));
const out: Packed = { hidden: H, s1: a.s, s2: b.s, w1: a.d, b1: rd(P[1]), w2: b.d, b2: rd(P[3]), metrics: { trainSize: TRAIN, testSize: TEST, accuracy: 0, confusion: [] } };
const q = unpack(out), conf = CLASSES.map(() => CLASSES.map(() => 0));
for (const { x, y } of test) { const p = forward(q, x); conf[y][p.indexOf(Math.max(...p))]++; }
out.metrics.accuracy = conf.reduce((s, row, i) => s + row[i], 0) / TEST; out.metrics.confusion = conf;
writeFileSync(new URL('../src/ai/weights.json', import.meta.url), JSON.stringify(out));
console.table(conf); console.log('test accuracy (int8):', out.metrics.accuracy);
