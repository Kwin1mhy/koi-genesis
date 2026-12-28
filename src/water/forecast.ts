/** พยากรณ์ออกซิเจนล่วงหน้า 1-12 ชม. ด้วย ridge regression แยกโมเดลต่อช่วงเวลา */
import { lightAt, type Reading } from './water.ts';

export const HORIZON = 12;
export const LAGS = 24;
export interface Forecaster { weights: number[][]; mean: number[][]; std: number[][]; band: number[]; report: Report }
export interface Report { rows: number; test: number; mae: number; persistence: number; seasonal: number; coverage: number; byHorizon: { model: number; seasonal: number; persistence: number }[] }
export interface Point { hour: number; value: number; lo: number; hi: number }

function features(h: Reading[], t: number, k: number, aer = h[t].aerator): number[] {
  const now = h[t], a = h[t - 1], b = h[t - 2], at = now.hour + k;
  let sun = 0; for (let i = 1; i <= k; i++) sun += lightAt(now.hour + i);
  return [now.oxygen, a.oxygen, b.oxygen, h[t + k - LAGS].oxygen, now.temp, now.temp - a.temp, sun, lightAt(at), aer, aer * now.oxygen, aer * sun, now.rain, now.rain * sun, now.feed, now.fish, now.fish * (1 - aer), now.ammonia];
}

/** แก้ระบบสมการ (X'X + λI) w = X'y ด้วย Gaussian elimination */
export function solve(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}

const score = (w: number[], mu: number[], sd: number[], f: number[]) => { let s = w[f.length]; for (let i = 0; i < f.length; i++) s += w[i] * ((f[i] - mu[i]) / sd[i]); return s; };

/** แบ่งตามเวลา 70% เทรน 15% ปรับช่วงความเชื่อมั่น 15% ทดสอบ ไม่สุ่มสลับ เพื่อไม่ให้ข้อมูลอนาคตรั่ว */
export function train(h: Reading[], lambda = 1): Forecaster {
  const n = h.length, c1 = Math.floor(n * 0.7), c2 = Math.floor(n * 0.85);
  const f: Forecaster = { weights: [], mean: [], std: [], band: [], report: { rows: n, test: n - c2, mae: 0, persistence: 0, seasonal: 0, coverage: 0, byHorizon: [] } };
  for (let k = 1; k <= HORIZON; k++) {
    const X: number[][] = [], y: number[] = [];
    for (let t = LAGS; t + k < c1; t++) { X.push(features(h, t, k)); y.push(h[t + k].oxygen); }
    const d = X[0].length, mu = Array(d).fill(0), sd = Array(d).fill(0);
    for (const x of X) for (let i = 0; i < d; i++) mu[i] += x[i] / X.length;
    for (const x of X) for (let i = 0; i < d; i++) sd[i] += (x[i] - mu[i]) ** 2 / X.length;
    for (let i = 0; i < d; i++) sd[i] = Math.sqrt(sd[i]) || 1;
    const A = Array.from({ length: d + 1 }, () => Array(d + 1).fill(0)), b = Array(d + 1).fill(0);
    X.forEach((x, r) => { const z = [...x.map((v, i) => (v - mu[i]) / sd[i]), 1]; for (let i = 0; i <= d; i++) { b[i] += z[i] * y[r]; for (let j = 0; j <= d; j++) A[i][j] += z[i] * z[j]; } });
    for (let i = 0; i < d; i++) A[i][i] += lambda;
    const w = solve(A, b);
    const errs: number[] = [];
    for (let t = c1; t + k < c2; t++) errs.push(Math.abs(score(w, mu, sd, features(h, t, k)) - h[t + k].oxygen));
    errs.sort((a, q) => a - q);
    const band = errs[Math.floor(errs.length * 0.9)];
    let m = 0, p = 0, s = 0, inside = 0, cnt = 0;
    for (let t = c2; t + k < n; t++) {
      const truth = h[t + k].oxygen, e = Math.abs(score(w, mu, sd, features(h, t, k)) - truth);
      m += e; p += Math.abs(h[t].oxygen - truth); s += Math.abs(h[t + k - LAGS].oxygen - truth); if (e <= band) inside++; cnt++;
    }
    f.weights.push(w); f.mean.push(mu); f.std.push(sd); f.band.push(band);
    f.report.byHorizon.push({ model: m / cnt, persistence: p / cnt, seasonal: s / cnt });
    f.report.coverage += inside / cnt / HORIZON;
  }
  const avg = (key: 'model' | 'persistence' | 'seasonal') => f.report.byHorizon.reduce((a, r) => a + r[key], 0) / HORIZON;
  f.report.mae = avg('model'); f.report.persistence = avg('persistence'); f.report.seasonal = avg('seasonal');
  return f;
}

/** aerator: ใช้ถามว่า "ถ้าเปิดหรือปิดปั๊มตอนนี้จะเป็นอย่างไร" */
export function predict(f: Forecaster, h: Reading[], aerator?: boolean): Point[] {
  const t = h.length - 1;
  return f.weights.map((w, i) => {
    const v = score(w, f.mean[i], f.std[i], features(h, t, i + 1, aerator === undefined ? undefined : +aerator));
    return { hour: h[t].hour + i + 1, value: Math.max(0, v), lo: Math.max(0, v - f.band[i]), hi: v + f.band[i] };
  });
}
