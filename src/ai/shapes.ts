/** นิยามรูปทรงที่ใช้ร่วมกันทั้งตอนสร้างข้อมูลเทรน ตอนวาดไอคอน และตอนให้ปลาว่ายเรียงรูป */
export interface Pt { x: number; y: number }
export const SHAPES = ['circle', 'heart', 'star', 'infinity', 'triangle'] as const;
export type ShapeName = (typeof SHAPES)[number];
/** คลาสสุดท้ายคือ "ไม่ใช่รูปที่รู้จัก" ให้โมเดลปฏิเสธเส้นขยุกขยิกได้ */
export const CLASSES = [...SHAPES, 'other'] as const;
export type ClassName = (typeof CLASSES)[number];
export const LABEL: Record<ClassName, string> = {
  circle: 'วงกลม', heart: 'หัวใจ', star: 'ดาว', infinity: 'อินฟินิตี้', triangle: 'สามเหลี่ยม', other: 'รูปอื่น',
};

const poly = (v: Pt[], t: number): Pt => {
  const k = t * v.length, i = Math.floor(k) % v.length, f = k - Math.floor(k), a = v[i], b = v[(i + 1) % v.length];
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
};
const ring = (n: number, r: (i: number) => number, step = 1): Pt[] =>
  Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + ((i * step) / n) * Math.PI * 2; return { x: Math.cos(a) * r(i), y: Math.sin(a) * r(i) }; });

const STAR = ring(10, (i) => (i % 2 ? 0.45 : 1.05));
const TRI = ring(3, () => 1.1);
/** ดาวแบบลากเส้นเดียว 5 ขีด ที่คนชอบวาดกัน */
export const PENTAGRAM = ring(5, () => 1, 2);

/** จุดบนรูปที่ t ใน 0..1 พิกัดราว -1..1 แกน y ชี้ลงเหมือนจอ */
export function shapePoint(name: ShapeName, t: number): Pt {
  const a = t * Math.PI * 2;
  switch (name) {
    case 'circle': return { x: Math.cos(a), y: Math.sin(a) };
    case 'heart': return { x: (16 * Math.sin(a) ** 3) / 16, y: -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 15 - 0.12 };
    case 'infinity': { const d = 1 + Math.sin(a) ** 2; return { x: (1.3 * Math.cos(a)) / d, y: (1.5 * Math.sin(a) * Math.cos(a)) / d }; }
    case 'star': return poly(STAR, t);
    case 'triangle': return poly(TRI, t);
  }
}

/** แบ่งเส้นเป็นจุดระยะห่างเท่ากัน */
export function resample(pts: Pt[], n: number, closed = false): Pt[] {
  const src = closed ? [...pts, pts[0]] : pts;
  const cum = [0];
  for (let i = 1; i < src.length; i++) cum.push(cum[i - 1] + Math.hypot(src[i].x - src[i - 1].x, src[i].y - src[i - 1].y));
  const total = cum[cum.length - 1] || 1e-6, out: Pt[] = [];
  let j = 1;
  for (let i = 0; i < n; i++) {
    const d = (total * i) / (closed ? n : n - 1);
    while (j < src.length - 1 && cum[j] < d) j++;
    const f = Math.min(1, Math.max(0, (d - cum[j - 1]) / (cum[j] - cum[j - 1] || 1e-6)));
    out.push({ x: src[j - 1].x + (src[j].x - src[j - 1].x) * f, y: src[j - 1].y + (src[j].y - src[j - 1].y) * f });
  }
  return out;
}

export const shapePath = (name: ShapeName, n: number): Pt[] =>
  resample(Array.from({ length: 600 }, (_, i) => shapePoint(name, i / 600)), n, true);
