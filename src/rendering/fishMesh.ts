import { JOINTS, type Fish } from '../simulation/world.ts';

/** x,y | u,v,part | tx,ty | qx,qy */
export const STRIDE = 9;
const SEG = 40, ACROSS = 8;
const FAN_A = 9, FAN_R = 4;
export const MAX_VERTS = 3400;

// ความกว้างครึ่งตัวเทียบกับความยาว วัดจากหัวไปโคนหาง
const PROFILE: [number, number][] = [
  [0, 0.022], [0.012, 0.036], [0.035, 0.05], [0.08, 0.067], [0.15, 0.084], [0.24, 0.097], [0.34, 0.1], [0.46, 0.092],
  [0.6, 0.073], [0.74, 0.05], [0.87, 0.031], [0.95, 0.024], [1, 0.022],
];
export function halfWidth(u: number) {
  for (let i = 1; i < PROFILE.length; i++) if (u <= PROFILE[i][0]) {
    const [a, wa] = PROFILE[i - 1], [b, wb] = PROFILE[i], t = (u - a) / (b - a), s = t * t * (3 - 2 * t);
    return wa + (wb - wa) * (0.5 * t + 0.5 * s);
  }
  return PROFILE[PROFILE.length - 1][1];
}

const px = new Float32Array(SEG + 16), py = new Float32Array(SEG + 16), tx = new Float32Array(SEG + 16), ty = new Float32Array(SEG + 16);

/** สร้างผิวปลาจากกระดูกสันหลัง + คลื่นการว่าย คืนจำนวนเวอร์เท็กซ์ */
export function buildFish(f: Fish, out: Float32Array, time: number): number {
  let o = 0;
  const L = f.len, s = f.spine;
  const vert = (x: number, y: number, u: number, v: number, part: number, tX: number, tY: number, qx: number, qy: number) => {
    out[o++] = x; out[o++] = y; out[o++] = u; out[o++] = v; out[o++] = part; out[o++] = tX; out[o++] = tY; out[o++] = qx; out[o++] = qy;
  };
  // เส้นกลางตัว ต่อเลยไปถึงปลายหาง (u > 1) เพื่อให้หางพลิ้วต่อเนื่องจากลำตัว
  const total = SEG + 9;
  for (let i = 0; i <= total; i++) {
    const u = i / SEG, k = Math.min(u, 1) * (JOINTS - 1), j = Math.min(JOINTS - 2, Math.floor(k)), t = k - j;
    const a = Math.max(0, j - 1), b = j, c = j + 1, d = Math.min(JOINTS - 1, j + 2);
    const cr = (n: number) => {
      const A = s[a * 2 + n], B = s[b * 2 + n], C = s[c * 2 + n], D = s[d * 2 + n];
      return 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t * t + (3 * B - A - 3 * C + D) * t * t * t);
    };
    let x = cr(0), y = cr(1);
    const e = (JOINTS - 1) * 2;
    let dx = s[c * 2] - s[b * 2], dy = s[c * 2 + 1] - s[b * 2 + 1];
    if (u > 1) { dx = s[e] - s[e - 2]; dy = s[e + 1] - s[e - 1]; }
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    if (u > 1) { x += dx * (u - 1) * L; y += dy * (u - 1) * L; }
    const w = L * f.amp * (0.1 + 1.05 * u * u - 0.25 * u) * Math.sin(f.phase - u * 5.2);
    px[i] = x - dy * w; py[i] = y + dx * w;
  }
  for (let i = 0; i <= total; i++) {
    const a = Math.max(0, i - 1), b = Math.min(total, i + 1), dx = px[a] - px[b], dy = py[a] - py[b], l = Math.hypot(dx, dy) || 1;
    tx[i] = dx / l; ty[i] = dy / l; // ชี้ไปทางหัว
  }

  const fan = (iu: number, side: number, len: number, a0: number, a1: number, bend: number) => {
    const i = Math.round(iu * SEG), hw = halfWidth(iu) * L * 0.8;
    const bx = px[i] - ty[i] * hw * side, by = py[i] + tx[i] * hw * side, back = Math.atan2(-ty[i], -tx[i]);
    const at = (ia: number, ir: number) => {
      const v = (ia / FAN_A) * 2 - 1, r = ir / FAN_R, ang = back - side * (a0 + (a1 - a0) * (ia / FAN_A)) + side * bend * r;
      const R = len * L * r * (1 - 0.32 * ((ia / FAN_A) * 1) ** 1.5) + 0.004;
      vert(bx + Math.cos(ang) * R, by + Math.sin(ang) * R, r, v, 1, Math.cos(ang), Math.sin(ang), iu + r * 0.05, 0.06 * side);
    };
    for (let ia = 0; ia < FAN_A; ia++) for (let ir = 0; ir < FAN_R; ir++) { at(ia, ir); at(ia + 1, ir); at(ia, ir + 1); at(ia, ir + 1); at(ia + 1, ir); at(ia + 1, ir + 1); }
  };
  // ครีบอกกางออกตอนเลี้ยวหรือลอยช้า หุบตอนพุ่ง
  const fold = Math.min(1, f.speed / 2.4), flap = Math.sin(time * 2.1 + f.seed) * 0.13;
  for (const sd of [1, -1]) {
    const open = (1.02 - fold * 0.55) + flap * sd + f.turn * sd * -0.16;
    fan(0.23, sd, 0.185, open * 0.35, open + 0.42, 0.22 + flap);
    fan(0.52, sd, 0.1, 0.16, 0.72 - fold * 0.25, 0.12);
  }

  // หาง
  const roll = Math.sin(f.phase - 5.6) * 0.3;
  const tail = (ir: number, ia: number) => {
    const r = ir / 8, v = (ia / ACROSS) * 2 - 1, i = SEG - 1 + ir, spread = L * (0.021 + 0.098 * Math.pow(r, 0.85)) * (1 + roll * Math.sign(v));
    vert(px[i] - ty[i] * v * spread, py[i] + tx[i] * v * spread, r, v, 2, tx[i], ty[i], 1 + r * 0.1, v * 0.05);
  };
  for (let ir = 0; ir < 8; ir++) for (let ia = 0; ia < ACROSS; ia++) { tail(ir, ia); tail(ir, ia + 1); tail(ir + 1, ia); tail(ir + 1, ia); tail(ir, ia + 1); tail(ir + 1, ia + 1); }

  // หนวด
  for (const sd of [1, -1]) {
    const bx = px[1] - ty[1] * 0.034 * L * sd, by = py[1] + tx[1] * 0.034 * L * sd, a = Math.atan2(ty[1], tx[1]) + sd * (1.0 + 0.15 * Math.sin(f.phase * 0.5));
    const ex = bx + Math.cos(a) * L * 0.034, ey = by + Math.sin(a) * L * 0.034, nx = -Math.sin(a) * L * 0.0035, ny = Math.cos(a) * L * 0.0035;
    vert(bx + nx, by + ny, 0, 0, 4, 1, 0, 0, 0); vert(bx - nx, by - ny, 0, 0, 4, 1, 0, 0, 0); vert(ex, ey, 1, 0, 4, 1, 0, 0, 0);
  }

  // ลำตัว: จุดเริ่ม u=0 ปิดปลายจมูกให้มน
  const body = (i: number, ia: number) => {
    const u = i / SEG, v = Math.sin((((ia / ACROSS) * 2 - 1) * Math.PI) / 2), hw = halfWidth(u);
    vert(px[i] - ty[i] * v * hw * L, py[i] + tx[i] * v * hw * L, u, v, 0, tx[i], ty[i], u, v * hw);
  };
  const nx = px[0] + tx[0] * L * 0.016, ny = py[0] + ty[0] * L * 0.016;
  for (let ia = 0; ia < ACROSS; ia++) { body(0, ia); body(0, ia + 1); const v = Math.sin((((ia + 0.5) / ACROSS) * 2 - 1) * Math.PI / 2); vert(nx - ty[0] * v * 0.012 * L, ny + tx[0] * v * 0.012 * L, 0, v * 0.9, 0, tx[0], ty[0], 0, v * 0.02); }
  for (let i = 0; i < SEG; i++) for (let ia = 0; ia < ACROSS; ia++) { body(i, ia); body(i, ia + 1); body(i + 1, ia); body(i + 1, ia); body(i, ia + 1); body(i + 1, ia + 1); }

  // ครีบหลัง พับเอนตามจังหวะว่าย
  const lean = Math.sin(f.phase - 2.4) * 0.03 + f.turn * 0.012;
  const dors = (k: number, e: number) => {
    const i = Math.round((0.36 + 0.3 * (k / 10)) * SEG), h = Math.sin(Math.min(1, (k + 1.2) / 5) * Math.PI / 2) * (1 - 0.5 * (k / 10));
    const w = (e ? lean * h * 1.6 + 0.004 : -0.004) * L;
    vert(px[i] - ty[i] * w - tx[i] * e * 0.03 * L, py[i] + tx[i] * w - ty[i] * e * 0.03 * L, e * 0.8, (k / 10) * 1.7 - 0.85, 3, tx[i], ty[i], 0.36 + 0.03 * k, 0);
  };
  for (let k = 0; k < 10; k++) { dors(k, 0); dors(k + 1, 0); dors(k, 1); dors(k, 1); dors(k + 1, 0); dors(k + 1, 1); }
  return o / STRIDE;
}
