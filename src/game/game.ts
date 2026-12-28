/** กติกาเกม: เวลา ชีวิต การตาย การผสมพันธุ์ เหรียญ และสมุดสะสม ไม่แตะ DOM จึงเทสต์ได้ */
import { GROWN, sizeAt, type Fish, type FishSpec, type World } from '../simulation/world.ts';
import { RARITY, VARIETIES, varietyOf, type VarietyId } from '../content/varieties.ts';
import { child } from './genes.ts';
import { draw, PRICE } from './gacha.ts';

export const CAPACITY = 24;
export const FEEDER_PRICE = 250;
export const COURT_HOURS = 2;
export const HATCH_HOURS = 10;
const REST_HOURS = 30;
const DISCOVERY = 50;
const INCOME = [2, 4, 8, 15], RESALE = [20, 50, 120, 300];

export interface Clutch { specs: FishSpec[]; left: number; pad: number; mom: string; dad: string }
export interface Note { day: number; text: string }
export interface Save {
  v: 2; hour: number; coins: number; pity: number; pulls: number; album: VarietyId[]; feeder: boolean; aerator: boolean;
  fish: FishSpec[]; eggs: Clutch[]; notes: Note[]; born: number; lost: number;
}
export type Stage = 'fry' | 'young' | 'adult' | 'old';
export const STAGE: Record<Stage, string> = { fry: 'ลูกปลา', young: 'วัยรุ่น', adult: 'โตเต็มวัย', old: 'ชรา' };
export const stageOf = (f: Pick<Fish, 'age' | 'lifespan'>): Stage => (f.age < 1 ? 'fry' : f.age < GROWN ? 'young' : f.age > f.lifespan * 0.8 ? 'old' : 'adult');

const NAMES = ['ลำดวน', 'ข้าวตอก', 'มะลิ', 'น้ำผึ้ง', 'ใบเตย', 'บุหลัน', 'ขนุน', 'ดาวเรือง', 'สายหมอก', 'โกโก้', 'ส้มโอ', 'ราตรี', 'พลอย', 'คราม', 'มุก', 'ชาเย็น', 'บัวลอย', 'ทับทิม', 'ฟ้าใส', 'ปุยเมฆ', 'กะทิ', 'ลูกชุบ', 'จำปา', 'ตะวัน', 'น้ำค้าง', 'ถั่วแดง', 'มะขาม', 'เฉาก๊วย', 'ใบบัว', 'ทองเอก', 'ลอดช่อง', 'แก้ว', 'จันทน์', 'สังขยา', 'พุทรา', 'ไข่มุก'];

export class Game {
  coins = 300;
  pity = 0;
  pulls = 0;
  album: VarietyId[] = [];
  feeder = false;
  eggs: Clutch[] = [];
  notes: Note[] = [];
  born = 0;
  lost = 0;
  hour = 9.5;
  courtLeft = 0;
  /** ข้อความล่าสุดให้หน้าจอแสดง */
  toast: { id: number; text: string } | null = null;
  onFeed: (pellets: number) => void = () => {};

  constructor(readonly world: World, private rnd: () => number = Math.random) {
    world.onGone = (f) => { this.lost++; void f; };
  }
  get day() { return Math.floor(this.hour / 24) + 1; }
  alive() { return this.world.fishes.filter((f) => !f.leaving && !f.dying); }
  room() { return CAPACITY - this.alive().length - this.eggs.reduce((n, e) => n + e.specs.length, 0); }

  say(text: string) { this.toast = { id: (this.toast?.id ?? 0) + 1, text }; this.notes.unshift({ day: this.day, text }); this.notes.length = Math.min(this.notes.length, 40); }
  discover(id: VarietyId): boolean {
    if (this.album.includes(id)) return false;
    this.album.push(id); return true;
  }
  newName() { const used = new Set(this.world.fishes.map((f) => f.name)), free = NAMES.filter((n) => !used.has(n)); return free.length ? free[Math.floor(this.rnd() * free.length)] : `ปลาหมายเลข ${this.born + this.pulls + 1}`; }

  // ---------- เวลาเดิน ----------
  advance(hours: number, oxygen: number, ammonia: number) {
    let left = hours;
    while (left > 1e-9) { const dt = Math.min(left, 0.5); left -= dt; this.tick(dt, oxygen, ammonia); }
  }
  private tick(dt: number, oxygen: number, ammonia: number) {
    const before = this.hour; this.hour += dt;
    const passed = (clock: number) => Math.floor((before - clock) / 24) !== Math.floor((this.hour - clock) / 24);
    for (const f of this.alive()) {
      f.age += dt / 24; f.len = sizeAt(f.adultLen, f.age); f.rest = Math.max(0, f.rest - dt);
      f.hunger = Math.min(1, f.hunger + dt / 30);
      let d = f.hunger < 0.7 ? 1.4 : 0, why = '';
      if (f.hunger > 0.93) { d -= 2.2; why = 'ขาดอาหาร'; }
      if (oxygen < 4) { d -= (4 - oxygen) * 3; why = 'ออกซิเจนในน้ำต่ำเกินไป'; }
      if (ammonia > 1) { d -= (ammonia - 1) * 3 + 1; why ||= 'น้ำเสีย'; }
      f.health = Math.min(100, Math.max(0, f.health + d * dt));
      if (f.age >= f.lifespan) this.kill(f, 'หมดอายุขัยอย่างสงบ'); else if (f.health <= 0) this.kill(f, why || 'ป่วย');
    }
    if (this.world.court) {
      const c = this.world.court, a = this.find(c.a), b = this.find(c.b);
      if (!a || !b || a.dying || b.dying || a.leaving || b.leaving) this.world.court = null;
      else if ((this.courtLeft -= dt) <= 0) this.lay(a, b);
    }
    for (const e of [...this.eggs]) if ((e.left -= dt) <= 0) this.hatch(e);
    if (this.feeder && (passed(8) || passed(17))) { const n = Math.min(70, this.alive().length * 3); this.scatterFood(n); }
    if (passed(6)) this.morning();
  }
  private scatterFood(n: number) { const w = this.world; for (let i = 0; i < n; i += 5) w.feed(w.w * (0.2 + 0.6 * this.rnd()), w.h * (0.25 + 0.5 * this.rnd()), 5); this.onFeed(n); }
  private morning() {
    const pay = this.alive().filter((f) => f.health > 50).reduce((s, f) => s + INCOME[varietyOf(f.variety).rarity], 0);
    if (pay) { this.coins += pay; this.say(`เช้าวันที่ ${this.day} มีคนมาชมบ่อ ได้ ${pay} เหรียญ`); }
    // บ่อที่สุขภาพดีมีโอกาสผสมพันธุ์กันเอง
    if (!this.world.court && !this.eggs.length && this.alive().length <= 16 && this.rnd() < 0.35) {
      const ok = this.alive().filter((f) => !this.unfit(f)), a = ok.filter((f) => f.sex === 'f'), b = ok.filter((f) => f.sex === 'm');
      if (a.length && b.length) this.pair(a[Math.floor(this.rnd() * a.length)].id, b[Math.floor(this.rnd() * b.length)].id);
    }
  }
  private kill(f: Fish, why: string) { f.dying = 0.001; this.say(`${f.name || 'ปลา'}จากไปแล้ว ${why} อายุ ${Math.floor(f.age)} วัน`); }

  // ---------- ผสมพันธุ์ ----------
  find(id: number) { return this.world.fishes.find((f) => f.id === id); }
  /** เหตุผลที่ยังผสมพันธุ์ไม่ได้ หรือ null ถ้าพร้อม */
  unfit(f: Fish): string | null {
    if (f.dying || f.leaving) return 'ไม่อยู่ในบ่อแล้ว';
    const s = stageOf(f);
    if (s === 'fry' || s === 'young') return `ยังไม่โต อีก ${Math.max(1, Math.ceil(GROWN - f.age))} วัน`;
    if (s === 'old') return 'แก่เกินไป';
    if (f.rest > 0) return `พักอยู่ อีก ${Math.ceil(f.rest)} ชั่วโมง`;
    if (f.health < 60) return 'สุขภาพไม่ดี';
    if (f.hunger > 0.75) return 'หิวอยู่ ให้อาหารก่อน';
    return null;
  }
  pair(x: number, y: number): string | null {
    const a = this.find(x), b = this.find(y);
    if (!a || !b) return 'ไม่พบปลา';
    const bad = this.unfit(a) ?? this.unfit(b);
    if (bad) return bad;
    if (a.sex === b.sex) return 'ต้องเป็นตัวผู้กับตัวเมีย';
    if (this.world.court) return 'มีคู่อื่นกำลังผสมพันธุ์อยู่';
    if (this.room() < 1) return 'บ่อเต็มแล้ว';
    const w = this.world;
    w.formation = null;
    w.court = { a: a.id, b: b.id, x: w.w * 0.5 + (this.rnd() - 0.5) * w.w * 0.2, y: w.h * 0.55 };
    this.courtLeft = COURT_HOURS;
    this.say(`${a.name}กับ${b.name}กำลังจับคู่กัน`);
    return null;
  }
  private lay(a: Fish, b: Fish) {
    const [mom, dad] = a.sex === 'f' ? [a, b] : [b, a];
    this.world.court = null; a.rest = b.rest = REST_HOURS;
    const n = Math.min(this.room(), 2 + Math.floor(this.rnd() * 3));
    if (n < 1) return;
    this.eggs.push({ specs: Array.from({ length: n }, () => child(mom, dad, '', this.rnd)), left: HATCH_HOURS, pad: Math.floor(this.rnd() * 4), mom: mom.name, dad: dad.name });
    this.placeEggs();
    this.say(`${mom.name}วางไข่แล้ว อีก ${HATCH_HOURS} ชั่วโมงในเกมจะฟัก`);
  }
  /** ไข่เกาะขอบใบบัว คำนวณใหม่ได้เมื่อขนาดจอเปลี่ยน */
  placeEggs() {
    const w = this.world, spot = [[3, -0.6], [7, 2.2], [6, 2.6], [8, 1.7]];
    w.eggs = this.eggs.map((e) => { const [p, a] = spot[e.pad % 4], q = w.pads[p]; return { x: Math.min(w.w - 0.6, Math.max(0.6, q.hx + Math.cos(a) * (q.r + 0.32))), y: Math.min(w.h - 0.6, Math.max(0.6, q.hy + Math.sin(a) * (q.r + 0.32))) }; });
  }
  private hatch(e: Clutch) {
    const at = this.world.eggs[this.eggs.indexOf(e)] ?? { x: this.world.w / 2, y: this.world.h / 2 };
    this.eggs.splice(this.eggs.indexOf(e), 1);
    const fresh: string[] = [];
    for (const s of e.specs) {
      const f = this.world.addFish({ ...s, name: this.newName() }, false);
      const dx = at.x - f.x, dy = at.y - f.y; f.x = at.x; f.y = at.y;
      for (let i = 0; i < f.spine.length; i += 2) { f.spine[i] += dx; f.spine[i + 1] += dy; }
      this.born++;
      if (this.discover(f.variety)) { this.coins += DISCOVERY; fresh.push(varietyOf(f.variety).name); }
    }
    this.placeEggs();
    this.say(`ลูกของ${e.mom}กับ${e.dad}ฟักแล้ว ${e.specs.length} ตัว${fresh.length ? ` พบสายพันธุ์ใหม่ ${fresh.join(', ')} รับ ${DISCOVERY * fresh.length} เหรียญ` : ''}`);
  }

  // ---------- สุ่มและซื้อขาย ----------
  /** ปลาเหลือน้อยจนไปต่อไม่ได้ สุ่มฟรีให้ */
  rescue() { return this.alive().length < 2 && this.coins < PRICE; }
  pull(): { fish: Fish; fresh: boolean } | string {
    if (this.room() < 1) return 'บ่อเต็มแล้ว ส่งปลาบางตัวไปบ้านใหม่ก่อน';
    if (!this.rescue()) { if (this.coins < PRICE) return `เหรียญไม่พอ ต้องใช้ ${PRICE} เหรียญ`; this.coins -= PRICE; }
    const d = draw(this.pity, this.rnd); this.pity = d.sincePity; this.pulls++;
    const fish = this.world.addFish({ name: this.newName(), variety: d.variety, age: GROWN + this.rnd(), hunger: 0.4 }), fresh = this.discover(d.variety);
    if (fresh) this.coins += DISCOVERY;
    this.notes.unshift({ day: this.day, text: `สุ่มได้${varietyOf(d.variety).name} (${RARITY[d.rarity]}) ชื่อ${fish.name}` });
    return { fish, fresh };
  }
  price(f: Pick<Fish, 'variety' | 'age'>) { return Math.round(RESALE[varietyOf(f.variety).rarity] * (f.age < GROWN ? 0.5 : 1)); }
  sell(id: number): boolean {
    const f = this.find(id);
    if (!f || f.leaving || f.dying) return false;
    const got = this.price(f); this.world.releaseFish(id); this.coins += got;
    this.say(`${f.name}ย้ายไปบ้านใหม่ ได้ ${got} เหรียญ`); return true;
  }
  buyFeeder(): boolean { if (this.feeder || this.coins < FEEDER_PRICE) return false; this.coins -= FEEDER_PRICE; this.feeder = true; this.say('ติดเครื่องให้อาหารแล้ว จะให้ทุกวันเวลา 08:00 และ 17:00'); return true; }

  // ---------- บันทึกเกม ----------
  save(): Save {
    const fish = this.alive().map(({ name, variety, seed, hunger, bold, eaten, sex, age, lifespan, health, adultLen, rest, gen, parents }): FishSpec => ({ name, variety, seed, hunger, bold, eaten, sex, age, lifespan, health, adultLen, rest, gen, parents }));
    return { v: 2, hour: this.hour, coins: this.coins, pity: this.pity, pulls: this.pulls, album: this.album, feeder: this.feeder, aerator: this.world.aerator, fish, eggs: this.eggs, notes: this.notes, born: this.born, lost: this.lost };
  }
  load(s: Save) {
    Object.assign(this, { hour: s.hour, coins: s.coins, pity: s.pity, pulls: s.pulls, album: s.album, feeder: s.feeder, eggs: s.eggs, notes: s.notes, born: s.born, lost: s.lost });
    this.world.aerator = s.aerator; this.world.populate(s.fish); this.placeEggs();
  }
  start(specs: FishSpec[]) { this.world.populate(specs); for (const f of specs) this.discover(f.variety); }
}

const known = new Set<string>(VARIETIES.map((v) => v.id));
const fishOk = (f: FishSpec) => !!f && typeof f.name === 'string' && known.has(f.variety) && [f.seed, f.age, f.lifespan, f.health, f.adultLen, f.hunger].every((n) => n === undefined || Number.isFinite(n));
/** ไฟล์บันทึกเสียหรือเก่าไป ให้เริ่มใหม่แทนที่จะพัง */
export function valid(d: unknown): d is Save {
  const s = d as Save;
  return !!s && s.v === 2 && [s.hour, s.coins, s.pity, s.pulls, s.born, s.lost].every(Number.isFinite) && Array.isArray(s.fish) && s.fish.every(fishOk) && Array.isArray(s.album) && s.album.every((a) => known.has(a))
    && Array.isArray(s.notes) && Array.isArray(s.eggs) && s.eggs.every((e) => Number.isFinite(e.left) && Array.isArray(e.specs) && e.specs.every(fishOk));
}
