/**
 * โลกของบ่อปลา: ตรรกะล้วน ไม่แตะ DOM หรือ WebGL จึงเขียนเทสต์ได้
 * หน่วยเป็น "world unit" พื้นที่บ่อคงที่ราว 160 ตารางหน่วย จอแนวนอนและแนวตั้งจึงเห็นปลาขนาดใกล้กัน
 */
import type { VarietyId } from '../content/varieties.ts';
import { shapePath, type ShapeName, type Pt } from '../ai/shapes.ts';

export const JOINTS = 14;
const AREA = 160;
const TAU = Math.PI * 2;

export interface Fish {
  id: number;
  name: string;
  variety: VarietyId;
  seed: number;
  len: number;
  /** 0 = ชิดผิวน้ำ, 1 = ลึก */
  depth: number;
  depthGoal: number;
  x: number;
  y: number;
  heading: number;
  turn: number;
  speed: number;
  phase: number;
  amp: number;
  hunger: number;
  /** ความกล้า 0..1 มีผลต่อการเข้าหานิ้วและการตกใจ */
  bold: number;
  spine: Float32Array;
  wander: number;
  fear: number;
  leaving: boolean;
  eaten: number;
  /** 0 = มีชีวิต, >0..1 = กำลังลอยจากไป */
  dying: number;
  sex: 'f' | 'm';
  /** อายุและอายุขัยเป็นวันในเกม */
  age: number;
  lifespan: number;
  health: number;
  adultLen: number;
  /** ชั่วโมงที่ต้องพักก่อนผสมพันธุ์อีก */
  rest: number;
  gen: number;
  parents: [string, string] | null;
}
export interface Pellet { x: number; y: number; vx: number; vy: number; age: number }
export interface Petal { x: number; y: number; vx: number; vy: number; rot: number; spin: number; size: number; tint: number }
export interface Pad { x: number; y: number; hx: number; hy: number; vx: number; vy: number; r: number; rot: number; seed: number }
export interface Flower { x: number; y: number; r: number; rot: number; tint: number; pad: number }
export interface Lantern { x: number; y: number; vx: number; vy: number; rot: number; seed: number }
export interface Drop { x: number; y: number; r: number; s: number }
export interface FishSpec extends Partial<Pick<Fish, 'seed' | 'len' | 'hunger' | 'bold' | 'eaten' | 'sex' | 'age' | 'lifespan' | 'health' | 'adultLen' | 'rest' | 'gen' | 'parents'>> { name: string; variety: VarietyId }
export interface Court { a: number; b: number; x: number; y: number }

/** ลูกปลาเริ่มที่ราว 1 ใน 4 ของตัวเต็มวัย โตเต็มที่เมื่ออายุ 3 วัน */
export const GROWN = 3;
export const sizeAt = (adult: number, age: number) => { const t = clamp(age / GROWN, 0, 1); return adult * (0.26 + 0.74 * t * (2 - t)); };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };

export class World {
  w = 16;
  h = 10;
  time = 0;
  fishes: Fish[] = [];
  pellets: Pellet[] = [];
  petals: Petal[] = [];
  pads: Pad[] = [];
  flowers: Flower[] = [];
  lanterns: Lantern[] = [];
  drops: Drop[] = [];
  pointer = { x: 0, y: 0, vx: 0, vy: 0, inside: false, still: 0 };
  formation: { name: ShapeName; path: Pt[]; total: number; until: number } | null = null;
  rain = 0;
  court: Court | null = null;
  eggs: Pt[] = [];
  aerator = true;
  /** 0..1 คุณภาพน้ำแย่ลง ปลาช้าลงและลอยขึ้นใกล้ผิวน้ำ */
  stress = 0;
  onGone: (f: Fish) => void = () => {};
  onEat: (f: Fish) => void = () => {};
  private nextId = 1;

  constructor(private rnd: () => number = Math.random) {}

  resize(aspect: number) {
    const h = Math.sqrt(AREA / aspect), w = h * aspect;
    const sx = w / this.w, sy = h / this.h;
    this.w = w; this.h = h;
    for (const f of this.fishes) {
      const nx = f.x * sx, ny = f.y * sy;
      for (let i = 0; i < JOINTS; i++) { f.spine[i * 2] += nx - f.x; f.spine[i * 2 + 1] += ny - f.y; }
      f.x = nx; f.y = ny;
    }
    for (const p of [...this.petals, ...this.lanterns, ...this.pellets]) { p.x *= sx; p.y *= sy; }
    this.formation = null;
    this.layoutPlants();
  }

  /** ใบบัวเกาะกลุ่มตามมุม เปิดพื้นที่กลางบ่อให้ปลา */
  private layoutPlants() {
    const { w, h } = this, low = w < h ? 3.5 : 2.75; // เว้นที่ให้ชื่อและแถบสถานะ
    const spots: [number, number, number][] = [
      [0.4, h - 0.5, 1.5], [2.35, h - 0.1, 0.95], [0.1, h - 2.7, 0.9], [1.5, h - low, 0.62],
      [w - 0.3, 0.7, 1.55], [w - 2.4, 0.15, 1.05], [w - 0.25, 2.9, 0.85], [w - 1.95, 1.75, 0.66], [w - 3.75, 0.55, 0.5],
      [w - 0.1, h - 0.1, 0.9], [w - 1.5, h + 0.05, 0.6],
    ];
    this.pads = spots.map(([x, y, r], i) => ({ x, y, hx: x, hy: y, vx: 0, vy: 0, r, rot: i * 2.4 + 0.6, seed: i * 7.13 + 1 }));
    this.flowers = [
      { x: 0, y: 0, r: 0.92, rot: 0.3, tint: 0, pad: 3 },
      { x: 0, y: 0, r: 0.98, rot: 1.1, tint: 0.15, pad: 7 },
      { x: 0, y: 0, r: 0.6, rot: 2.1, tint: 1, pad: 8 },
    ];
  }

  populate(specs: FishSpec[]) {
    for (const s of specs) this.addFish(s, false);
    for (let i = 0; i < 64; i++) this.petals.push({
      x: this.rnd() * this.w, y: this.rnd() * this.h, vx: 0, vy: 0, rot: this.rnd() * TAU,
      spin: (this.rnd() - 0.5) * 0.3, size: 0.1 + this.rnd() * 0.075, tint: this.rnd(),
    });
    for (let i = 0; i < 5; i++) this.lanterns.push({
      x: this.w * (0.2 + 0.15 * i), y: this.h * (0.3 + 0.4 * this.rnd()), vx: 0, vy: 0, rot: this.rnd() * TAU, seed: this.rnd() * 10,
    });
  }

  addFish(s: FishSpec, fromEdge = true): Fish {
    const r = this.rnd;
    const adultLen = s.adultLen ?? s.len ?? 1.75 + r() * 0.85, age = s.age ?? GROWN + r() * 5, len = sizeAt(adultLen, age);
    const left = r() < 0.5;
    const x = fromEdge ? (left ? -1.5 : this.w + 1.5) : this.w * (0.15 + 0.7 * r());
    const y = this.h * (0.2 + 0.6 * r());
    const heading = fromEdge ? (left ? 0 : Math.PI) : r() * TAU;
    const spine = new Float32Array(JOINTS * 2);
    const seg = (len * 0.94) / (JOINTS - 1);
    for (let i = 0; i < JOINTS; i++) { spine[i * 2] = x - Math.cos(heading) * seg * i; spine[i * 2 + 1] = y - Math.sin(heading) * seg * i; }
    const f: Fish = {
      id: this.nextId++, name: s.name, variety: s.variety, seed: s.seed ?? r() * 100, len, x, y, heading, spine,
      depth: r() * 0.7, depthGoal: r() * 0.7, turn: 0, speed: 0.8, phase: r() * TAU, amp: 0.05, hunger: s.hunger ?? 0.35 + r() * 0.35,
      bold: s.bold ?? r(), wander: r() * 100, fear: 0, leaving: false, eaten: s.eaten ?? 0, dying: 0, sex: s.sex ?? (r() < 0.5 ? 'f' : 'm'), age, adultLen,
      lifespan: s.lifespan ?? 16 + r() * 14, health: s.health ?? 100, rest: s.rest ?? 0, gen: s.gen ?? 1, parents: s.parents ?? null,
    };
    this.fishes.push(f);
    return f;
  }

  releaseFish(id: number) { const f = this.fishes.find((q) => q.id === id); if (f) f.leaving = true; }

  feed(x: number, y: number, n = 5) {
    for (let i = 0; i < n && this.pellets.length < 90; i++) {
      const a = this.rnd() * TAU, d = Math.sqrt(this.rnd()) * 0.5;
      this.pellets.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: Math.cos(a) * 0.25, vy: Math.sin(a) * 0.25, age: 0 });
      this.drops.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, r: 0.1, s: 0.16 });
    }
  }

  fishAt(x: number, y: number): Fish | null {
    let best: Fish | null = null, bd = 0.42;
    for (const f of this.fishes) if (!f.dying && !f.leaving) for (let i = 0; i < JOINTS; i += 2) {
      const d = Math.hypot(f.spine[i * 2] - x, f.spine[i * 2 + 1] - y);
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  form(name: ShapeName, seconds = 22) {
    const size = Math.min(this.w * 0.4, this.h * 0.335, 4);
    const path = shapePath(name, 200).map((p) => ({ x: this.w / 2 + p.x * size, y: this.h * 0.555 - p.y * size }));
    let total = 0;
    for (let i = 0; i < path.length; i++) { const q = path[(i + 1) % path.length]; total += Math.hypot(q.x - path[i].x, q.y - path[i].y); }
    this.formation = { name, path, total, until: this.time + seconds };
  }

  step(dt: number) {
    this.time += dt;
    const p = this.pointer;
    p.still += dt;
    p.vx *= Math.exp(-dt * 6); p.vy *= Math.exp(-dt * 6);
    if (this.formation && this.time > this.formation.until) this.formation = null;
    this.stepPellets(dt);
    this.fishes.forEach((f, i) => this.stepFish(f, i, dt));
    for (const f of this.fishes) if (f.dying >= 1) this.onGone(f);
    this.fishes = this.fishes.filter((f) => f.dying < 1 && !(f.leaving && (f.x < -2.5 || f.x > this.w + 2.5 || f.y < -2.5 || f.y > this.h + 2.5)));
    this.stepFloaters(dt);
    if (this.rain > 0) {
      const n = this.rain * 70 * dt;
      for (let k = Math.floor(n) + (this.rnd() < n % 1 ? 1 : 0); k > 0; k--)
        this.drops.push({ x: this.rnd() * this.w, y: this.rnd() * this.h, r: 0.075, s: 0.1 + this.rnd() * 0.16 });
    }
    if (this.aerator && this.rnd() < dt * 26) {
      const a = this.aeratorPos(), t = this.rnd() * TAU, d = this.rnd() * 0.42;
      this.drops.push({ x: a.x + Math.cos(t) * d, y: a.y + Math.sin(t) * d, r: 0.1, s: 0.09 });
    }
  }

  aeratorPos() { return { x: this.w * 0.09 + 0.4, y: this.h * 0.27 }; }

  private stepPellets(dt: number) {
    for (const q of this.pellets) {
      q.age += dt; q.x += q.vx * dt; q.y += q.vy * dt;
      q.vx *= Math.exp(-dt * 1.5); q.vy *= Math.exp(-dt * 1.5);
    }
    this.pellets = this.pellets.filter((q) => q.age < 45);
  }

  private stepFish(f: Fish, idx: number, dt: number) {
    const { w, h, pointer } = this;
    let ax = Math.cos(f.heading) * 0.8, ay = Math.sin(f.heading) * 0.8;
    const lively = 1 - this.stress * 0.55;
    let goal = (0.55 + 0.3 * Math.sin(this.time * 0.35 + f.seed) + f.bold * 0.2) * lively;
    f.wander += dt;
    const wa = f.heading + Math.sin(f.wander * 0.53 + f.seed) * 0.9 + Math.sin(f.wander * 0.21 + f.seed * 3) * 0.7;
    ax += Math.cos(wa) * 0.7; ay += Math.sin(wa) * 0.7;
    f.fear = Math.max(0, f.fear - dt * 0.8);
    let agile = 1;

    const court = this.court && (this.court.a === f.id || this.court.b === f.id) ? this.court : null;
    if (f.dying > 0) {
      f.dying = Math.min(1, f.dying + dt / 9); goal = 0.08; f.depthGoal = 0;
    } else if (court) {
      // คู่ที่ผสมพันธุ์ว่ายวนรอบกัน
      const t = this.time * 1.25 + (court.a === f.id ? 0 : Math.PI), dx = court.x + Math.cos(t) * 0.85 - f.x, dy = court.y + Math.sin(t) * 0.85 - f.y, d = Math.hypot(dx, dy) + 1e-4, pull = Math.min(d * 2.4, 5);
      ax = (dx / d) * pull - Math.sin(t) * 2; ay = (dy / d) * pull + Math.cos(t) * 2; f.depthGoal = 0;
      goal = clamp(1.05 + (dx * Math.cos(f.heading) + dy * Math.sin(f.heading)) * 1.1, 0.5, 2.8); agile = 2;
    } else if (f.leaving) {
      ax = f.x < w / 2 ? -3 : 3; ay = 0; goal = 1.8;
    } else {
      // กฎฝูงปลา (boids): เว้นระยะ หันตามเพื่อน เกาะกลุ่มหลวมๆ
      let cx = 0, cy = 0, hx = 0, hy = 0, n = 0;
      for (const o of this.fishes) {
        if (o === f) continue;
        const dx = f.x - o.x, dy = f.y - o.y, d = Math.hypot(dx, dy) + 1e-4;
        const room = this.formation ? 0.7 : 1.35;
        if (d < room) { const k = ((room - d) / room) * (this.formation ? 0.8 : 2.4); ax += (dx / d) * k; ay += (dy / d) * k; }
        if (d < 3.4) { cx += o.x; cy += o.y; hx += Math.cos(o.heading); hy += Math.sin(o.heading); n++; }
      }
      if (n && !this.formation) {
        ax += (hx / n) * 0.4 + (cx / n - f.x) * 0.07; ay += (hy / n) * 0.4 + (cy / n - f.y) * 0.07;
      }

      const form = this.formation;
      if (form) {
        // จุดเป้าหมายไหลไปตามเส้นรูป ปลาแต่ละตัวได้ตำแหน่งห่างเท่ากัน
        const cruise = 1.05;
        const at = (idx / this.fishes.length + ((this.time * cruise) / form.total)) % 1;
        const L = form.path.length, k = Math.floor(at * L);
        const t = form.path[k], t2 = form.path[(k + 3) % L];
        const tl = Math.hypot(t2.x - t.x, t2.y - t.y) + 1e-4;
        const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy);
        const pull = Math.min(d * 2.2, 5);
        ax = (dx / (d + 1e-4)) * pull + ((t2.x - t.x) / tl) * 2.2;
        ay = (dy / (d + 1e-4)) * pull + ((t2.y - t.y) / tl) * 2.2;
        const along = dx * Math.cos(f.heading) + dy * Math.sin(f.heading);
        goal = clamp(cruise + along * 1.1, 0.45, 3.2); agile = 1.9;
      } else {
        let food: Pellet | null = null, fd = 3 + f.hunger * 7;
        if (f.hunger > 0.06) for (const q of this.pellets) { const d = Math.hypot(q.x - f.x, q.y - f.y); if (d < fd) { fd = d; food = q; } }
        if (food) {
          ax += ((food.x - f.x) / fd) * 4; ay += ((food.y - f.y) / fd) * 4;
          goal = clamp(0.7 + fd * 0.8, 0.8, 2.3) * lively; agile = 1.7; f.depthGoal = 0;
          if (fd < 0.2 + f.len * 0.03) {
            this.pellets.splice(this.pellets.indexOf(food), 1);
            f.hunger = Math.max(0, f.hunger - 0.2); f.eaten++;
            this.drops.push({ x: food.x, y: food.y, r: 0.16, s: -0.3 });
            this.onEat(f);
          }
        } else if (pointer.inside) {
          const dx = pointer.x - f.x, dy = pointer.y - f.y, d = Math.hypot(dx, dy) + 1e-4;
          const fast = Math.hypot(pointer.vx, pointer.vy);
          if (fast > 9 && d < 2.2) f.fear = Math.max(f.fear, 1.1 - f.bold * 0.4);
          else if (d < 4.2 && d > 0.7 && pointer.still < 6) { const k = 0.5 + f.bold; ax += (dx / d) * k; ay += (dy / d) * k; }
          if (f.fear > 0.05) { ax -= (dx / d) * 5 * f.fear; ay -= (dy / d) * 5 * f.fear; }
        }
      }
      if (f.fear > 0.05) { goal = 1 + f.fear * 2.6; agile = 2.2; }
      const m = 1.1, k = 3.2;
      if (f.x < m) ax += (m - f.x) * k; if (f.x > w - m) ax -= (f.x - w + m) * k;
      if (f.y < m) ay += (m - f.y) * k; if (f.y > h - m) ay -= (f.y - h + m) * k;
    }

    const diff = wrap(Math.atan2(ay, ax) - f.heading);
    const maxTurn = 1.5 * agile;
    f.turn += (clamp(diff * 2.2, -maxTurn, maxTurn) - f.turn) * Math.min(1, dt * 5);
    f.heading = wrap(f.heading + f.turn * dt);
    const push = goal - f.speed;
    f.speed += push * Math.min(1, dt * (push > 0 ? 2.6 : 1.1));
    const effort = f.dying ? 0.008 : clamp(0.03 + f.speed * 0.017 + Math.max(0, push) * 0.03 + Math.abs(f.turn) * 0.008, 0.03, 0.095);
    f.amp += (effort - f.amp) * Math.min(1, dt * 3);
    f.phase += dt * (1.9 + f.speed * 3.9) * Math.min(2, 1.9 / f.len);
    f.x += Math.cos(f.heading) * f.speed * dt; f.y += Math.sin(f.heading) * f.speed * dt;

    if (this.rnd() < dt * 0.12) f.depthGoal = this.rnd() * 0.8;
    const dg = this.formation ? 0.05 : f.depthGoal * (1 - this.stress);
    f.depth += (dg - f.depth) * Math.min(1, dt * 0.7);

    this.stepSpine(f);
    // หางปลาที่ว่ายเร็วใกล้ผิวน้ำทำให้น้ำกระเพื่อมจริง
    if (f.depth < 0.35 && this.rnd() < dt * f.speed * 5) {
      const t = (JOINTS - 1) * 2;
      this.drops.push({ x: f.spine[t], y: f.spine[t + 1], r: 0.2, s: 0.028 * f.speed * (1 - f.depth * 2) });
    }
  }

  /** กระดูกสันหลังแบบโซ่: ข้อหลังตามข้อหน้า และจำกัดมุมงอให้ตัวโค้งนุ่ม */
  private stepSpine(f: Fish) {
    const s = f.spine, seg = (f.len * 0.94) / (JOINTS - 1);
    s[0] = f.x; s[1] = f.y;
    let prev = f.heading + Math.PI;
    for (let i = 1; i < JOINTS; i++) {
      const j = i * 2;
      let a = Math.atan2(s[j + 1] - s[j - 1], s[j] - s[j - 2]);
      a = prev + clamp(wrap(a - prev), -0.17, 0.17);
      s[j] = s[j - 2] + Math.cos(a) * seg; s[j + 1] = s[j - 1] + Math.sin(a) * seg;
      prev = a;
    }
  }

  private stepFloaters(dt: number) {
    const { w, h, pointer: p, formation: form } = this;
    const shove = (o: { x: number; y: number; vx: number; vy: number }, reach: number, k: number) => {
      if (!p.inside) return;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d < reach) { const f = (1 - d / reach) * k * dt; o.vx += clamp(p.vx, -12, 12) * f; o.vy += clamp(p.vy, -12, 12) * f; }
    };
    this.petals.forEach((q, i) => {
      if (form) {
        const t = form.path[Math.floor((i / this.petals.length) * form.path.length)];
        q.vx += ((t.x - q.x) * 2.2 - q.vx * 2.4) * dt; q.vy += ((t.y - q.y) * 2.2 - q.vy * 2.4) * dt;
      } else {
        q.vx += (0.05 + 0.05 * Math.sin(q.y * 0.9 + this.time * 0.13) - q.vx) * dt * 0.8;
        q.vy += (0.05 * Math.cos(q.x * 0.7 + this.time * 0.11) - q.vy) * dt * 0.8;
      }
      shove(q, 1.1, 5);
      q.x += q.vx * dt; q.y += q.vy * dt; q.rot += (q.spin + q.vx * 0.4) * dt;
      if (!form) { if (q.x > w + 0.3) q.x = -0.3; if (q.x < -0.3) q.x = w + 0.3; if (q.y > h + 0.3) q.y = -0.3; if (q.y < -0.3) q.y = h + 0.3; }
    });
    for (const a of this.pads) {
      shove(a, a.r + 0.4, 1.4);
      const sx = a.hx + Math.sin(this.time * 0.4 + a.seed) * 0.05, sy = a.hy + Math.cos(this.time * 0.33 + a.seed) * 0.05;
      a.vx += ((sx - a.x) * 1.6 - a.vx * 1.3) * dt; a.vy += ((sy - a.y) * 1.6 - a.vy * 1.3) * dt;
      a.x += a.vx * dt; a.y += a.vy * dt;
    }
    for (const fl of this.flowers) { const a = this.pads[fl.pad]; fl.x = a.x + Math.cos(a.seed) * a.r * 0.75; fl.y = a.y + Math.sin(a.seed) * a.r * 0.75; }
    for (const l of this.lanterns) {
      l.vx += (0.07 * Math.sin(this.time * 0.09 + l.seed) - l.vx) * dt * 0.6; l.vy += (0.06 * Math.cos(this.time * 0.07 + l.seed * 2) - l.vy) * dt * 0.6;
      if (l.x < 2) l.vx += dt * 0.3; if (l.x > w - 2) l.vx -= dt * 0.3; if (l.y < 2) l.vy += dt * 0.3; if (l.y > h - 2) l.vy -= dt * 0.3;
      if (form) { const dx = l.x - w / 2, dy = l.y - h / 2, d = Math.hypot(dx, dy) + 0.01; if (d < 5) { l.vx += (dx / d) * dt * 0.5; l.vy += (dy / d) * dt * 0.5; } }
      shove(l, 1.2, 3);
      l.x += l.vx * dt; l.y += l.vy * dt; l.rot += dt * 0.05;
    }
  }
}
