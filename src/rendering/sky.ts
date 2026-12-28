type V3 = [number, number, number];
export interface Sky { sun: V3; amb: V3; water: V3; skyA: V3; skyB: V3; caus: number; night: number }
const K: [number, Sky][] = [
  [0, { sun: [0.26, 0.34, 0.5], amb: [0.25, 0.33, 0.47], water: [0.03, 0.09, 0.14], skyA: [0.3, 0.42, 0.62], skyB: [0.01, 0.025, 0.05], caus: 0.42, night: 1 }],
  [5, { sun: [0.24, 0.3, 0.44], amb: [0.24, 0.3, 0.42], water: [0.035, 0.1, 0.14], skyA: [0.36, 0.45, 0.62], skyB: [0.015, 0.03, 0.05], caus: 0.42, night: 0.9 }],
  [6.5, { sun: [1.0, 0.72, 0.52], amb: [0.6, 0.62, 0.68], water: [0.07, 0.2, 0.2], skyA: [1.0, 0.84, 0.74], skyB: [0.08, 0.13, 0.13], caus: 0.62, night: 0.1 }],
  [9, { sun: [1.14, 1.06, 0.92], amb: [0.76, 0.84, 0.86], water: [0.055, 0.2, 0.17], skyA: [0.86, 0.95, 1.0], skyB: [0.05, 0.12, 0.09], caus: 0.85, night: 0 }],
  [15.5, { sun: [1.16, 1.06, 0.88], amb: [0.76, 0.84, 0.84], water: [0.055, 0.2, 0.17], skyA: [0.88, 0.96, 1.0], skyB: [0.05, 0.12, 0.09], caus: 0.85, night: 0 }],
  [17.7, { sun: [1.3, 0.78, 0.42], amb: [0.68, 0.6, 0.68], water: [0.09, 0.17, 0.2], skyA: [1.0, 0.68, 0.44], skyB: [0.11, 0.08, 0.13], caus: 0.72, night: 0.12 }],
  [19.2, { sun: [0.32, 0.32, 0.5], amb: [0.29, 0.33, 0.5], water: [0.04, 0.1, 0.16], skyA: [0.46, 0.44, 0.66], skyB: [0.03, 0.03, 0.07], caus: 0.45, night: 0.85 }],
  [24, { sun: [0.26, 0.34, 0.5], amb: [0.25, 0.33, 0.47], water: [0.03, 0.09, 0.14], skyA: [0.3, 0.42, 0.62], skyB: [0.01, 0.025, 0.05], caus: 0.42, night: 1 }],
];
/** สีแสงตามเวลา ไล่ระดับระหว่างคีย์เฟรม */
export function skyAt(hour: number, rain: number): Sky {
  const h = ((hour % 24) + 24) % 24;
  let i = 1; while (K[i][0] < h) i++;
  const [a, A] = K[i - 1], [b, B] = K[i], t = (h - a) / (b - a), s = t * t * (3 - 2 * t);
  const m = (x: number, y: number) => x + (y - x) * s, v = (x: V3, y: V3, k = 1): V3 => [m(x[0], y[0]) * k, m(x[1], y[1]) * k, m(x[2], y[2]) * k];
  const sky: Sky = { sun: v(A.sun, B.sun, 1 - rain * 0.55), amb: v(A.amb, B.amb, 1 - rain * 0.12), water: v(A.water, B.water), skyA: v(A.skyA, B.skyA, 1 - rain * 0.35), skyB: v(A.skyB, B.skyB), caus: m(A.caus, B.caus) * (1 - rain * 0.7), night: m(A.night, B.night) };
  return sky;
}
