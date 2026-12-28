import weights from '../ai/weights.json';
import { classify, unpack, type Metrics, type Packed, type Prediction } from '../ai/gesture.ts';
import type { Pt, ShapeName } from '../ai/shapes.ts';
import { Station, type Advice } from '../water/station.ts';
import type { Point } from '../water/forecast.ts';
import type { Reading, Water } from '../water/water.ts';
import { Ambience } from '../audio/sound.ts';
import { Renderer } from '../rendering/renderer.ts';
import { World, type Fish, type FishSpec } from '../simulation/world.ts';
import { Game, valid, type Note, type Stage, stageOf } from '../game/game.ts';
import { VARIETIES, type VarietyId } from '../content/varieties.ts';

export type Mode = 'feed' | 'draw';
export interface FishView extends Pick<Fish, 'id' | 'name' | 'variety' | 'seed' | 'hunger' | 'bold' | 'eaten' | 'len' | 'sex' | 'age' | 'lifespan' | 'health' | 'gen' | 'parents' | 'leaving'> {
  dying: boolean; stage: Stage; unfit: string | null; price: number;
}
export interface Reveal { id: number; variety: VarietyId; seed: number; name: string; sex: 'f' | 'm'; fresh: boolean }
export interface Snapshot {
  mode: Mode; paused: boolean; fast: boolean; rain: boolean; sound: boolean; aerator: boolean;
  water: Water; history: Reading[]; forecast: Point[]; advice: Advice;
  fish: FishView[]; selected: number | null; prediction: Prediction | null; forming: ShapeName | null; drawing: boolean; fps: number;
  day: number; coins: number; pity: number; album: VarietyId[]; feeder: boolean; eggs: { mom: string; dad: string; n: number; left: number }[]; notes: Note[];
  toast: Game['toast']; reveal: Reveal | null; courting: boolean; room: number; rescue: boolean; saved: boolean; born: number; lost: number;
}

const MIN_CONFIDENCE = 0.6;
const STORE = 'matcha-pond:save:v2', OLD_STORE = 'matcha-pond:fish:v1';
/** 1 ชั่วโมงในบ่อ = 15 วินาทีจริง ครบหนึ่งวันใน 6 นาที */
const HOURS_PER_SECOND = 1 / 15;
export const FAST = 6;
const STARTERS: FishSpec[] = [
  ['ส้มโอ', 'kohaku', 12.2, 'f', 4], ['ชาเย็น', 'kohaku', 55.9, 'm', 6], ['พลอย', 'sanke', 77.1, 'f', 5], ['บัวลอย', 'sanke', 31.6, 'm', 3.2], ['คราม', 'asagi', 23.4, 'm', 7], ['ฟ้าใส', 'asagi', 90.2, 'f', 4.5],
  ['ขมิ้น', 'karashi', 9, 'f', 3.5], ['ทองเอก', 'karashi', 61, 'm', 8], ['ทองหยอด', 'ogon', 3, 'm', 4], ['เกี๊ยว', 'kohaku', 64.4, 'f', 0.4],
].map(([name, variety, seed, sex, age]) => ({ name, variety, seed, sex, age, lifespan: 18 + ((seed as number) % 12) }) as FishSpec);

export const aiMetrics: Metrics = (weights as Packed).metrics;

/** เชื่อมโลกของบ่อ ตัววาดภาพ AI และข้อมูลน้ำ เข้าด้วยกัน React เห็นแค่ snapshot */
export class Pond {
  readonly world = new World();
  readonly station: Station;
  readonly game: Game;
  private reveal: Reveal | null = null;
  private lastSave = 0;
  private saved = false;
  private renderer: Renderer;
  private model = unpack(weights as Packed);
  private sound = new Ambience();
  private listeners = new Set<() => void>();
  private snap!: Snapshot;
  private mode: Mode = 'feed';
  private paused = false;
  private fast = false;
  private rainOn = false;
  private selected: number | null = null;
  private prediction: Prediction | null = null;
  private stroke: Pt[] | null = null;
  private jump = 0;
  private raf = 0;
  private last = 0;
  private pendingHours = 0;
  private lastEmit = 0;
  private quality = 1;
  private frames = 0;
  private spent = 0;
  private fps = 60;
  private off: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas);
    this.world.onEat = () => {};
    this.game = new Game(this.world);
    this.fit();
    this.restore();
    this.station = new Station(this.game.hour);
    this.game.onFeed = (n) => this.station.feed(n * 0.6);
    for (let i = 0; i < 240; i++) this.world.step(1 / 60);
    this.paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.syncControls();
    this.bind();
    this.emit();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------- สะพานไป React ----------
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.snap;
  private emit() {
    const s = this.station, w = this.world, g = this.game;
    this.snap = {
      mode: this.mode, paused: this.paused, fast: this.fast, rain: this.rainOn, sound: this.sound.on, aerator: w.aerator,
      water: s.water, history: [...s.history], forecast: s.forecast, advice: s.advice(),
      fish: w.fishes.map((f) => ({
        id: f.id, name: f.name, variety: f.variety, seed: f.seed, hunger: f.hunger, bold: f.bold, eaten: f.eaten, len: f.len, sex: f.sex, age: f.age, lifespan: f.lifespan, health: f.health, gen: f.gen, parents: f.parents, leaving: f.leaving,
        dying: f.dying > 0, stage: stageOf(f), unfit: g.unfit(f), price: g.price(f),
      })),
      day: g.day, coins: g.coins, pity: g.pity, album: [...g.album], feeder: g.feeder, eggs: g.eggs.map((e) => ({ mom: e.mom, dad: e.dad, n: e.specs.length, left: e.left })), notes: [...g.notes],
      toast: g.toast, reveal: this.reveal, courting: !!w.court, room: g.room(), rescue: g.rescue(), saved: this.saved, born: g.born, lost: g.lost,
      selected: this.selected, prediction: this.prediction, forming: w.formation?.name ?? null, drawing: !!this.stroke, fps: this.fps,
    };
    this.lastEmit = performance.now();
    this.listeners.forEach((f) => f());
  }

  // ---------- คำสั่งจากหน้าจอ ----------
  setMode(m: Mode) { this.mode = m; this.stroke = null; this.emit(); }
  feedAt(x: number, y: number) { const n = 5; this.world.feed(x, y, n); this.station.feed(n * 0.6); this.sound.plop(); }
  feedCenter() { this.feedAt(this.world.w * (0.35 + Math.random() * 0.3), this.world.h * (0.35 + Math.random() * 0.3)); this.emit(); }
  togglePause() { this.paused = !this.paused; this.emit(); }
  toggleFast() { this.fast = !this.fast; this.emit(); }
  toggleRain() { this.rainOn = !this.rainOn; this.syncControls(); this.emit(); }
  togglePump() { this.world.aerator = !this.world.aerator; this.syncControls(); this.emit(); }
  toggleSound() { this.sound.toggle(); this.sound.rain(this.rainOn); this.emit(); }
  skipTo(clock: number) { this.jump = this.station.until(clock); this.paused = false; this.emit(); }
  select(id: number | null) { this.selected = id; this.emit(); }
  form(name: ShapeName) { this.prediction = null; this.arrange(name); this.paused = false; this.emit(); }
  private arrange(name: ShapeName) { if (this.world.court) this.game.say('รอให้คู่ผสมพันธุ์เสร็จก่อน แล้วค่อยเรียงรูป'); else this.world.form(name); }
  scatter() { this.world.formation = null; this.prediction = null; this.emit(); }
  rename(id: number, name: string) { const f = this.world.fishes.find((q) => q.id === id); if (f) { f.name = name.slice(0, 24); this.save(); this.emit(); } }
  photo(variety: VarietyId, seed: number) { return this.renderer.portrait({ variety, seed }); }
  pair(a: number, b: number) { const bad = this.game.pair(a, b); if (bad) this.game.say(bad); this.paused = false; this.save(); this.emit(); }
  pull() {
    const r = this.game.pull();
    if (typeof r === 'string') this.game.say(r);
    else { const f = r.fish; this.reveal = { id: f.id, variety: f.variety, seed: f.seed, name: f.name, sex: f.sex, fresh: r.fresh }; this.sound.plop(); this.syncControls(); this.save(); }
    this.emit();
  }
  closeReveal() { this.reveal = null; this.emit(); }
  sell(id: number) { if (this.game.sell(id)) { if (this.selected === id) this.selected = null; this.syncControls(); this.save(); } this.emit(); }
  buyFeeder() { this.game.buyFeeder(); this.save(); this.emit(); }
  /** ลบบันทึกแล้วเริ่มวันแรกใหม่ */
  restart() {
    const w = this.world; w.fishes = []; w.petals = []; w.lanterns = []; w.pellets = []; w.eggs = []; w.court = null; w.formation = null; w.aerator = true;
    Object.assign(this.game, { coins: 300, pity: 0, pulls: 0, album: [], feeder: false, eggs: [], notes: [], born: 0, lost: 0, hour: 9.5 });
    this.selected = null; this.jump = 0; this.station.restart(9.5); this.game.start(STARTERS); this.syncControls(); this.game.say('เริ่มบ่อใหม่แล้ว'); this.save(); this.emit();
  }

  private syncControls() {
    this.station.controls = { aerator: this.world.aerator, rain: this.rainOn ? 1 : 0, fish: this.biomass() };
    this.station.refresh(); this.sound.rain(this.rainOn);
  }
  /** ลูกปลาหายใจน้อยกว่าตัวเต็มวัย จึงนับตามขนาด */
  private biomass() { return this.game.alive().reduce((n, f) => n + f.len / f.adultLen, 0); }
  private restore() {
    const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
    const d = read(STORE);
    if (valid(d)) return this.game.load(d);
    // ย้ายปลาจากเวอร์ชันแรกมาให้
    const old = read(OLD_STORE), known = new Set<string>(VARIETIES.map((v) => v.id));
    const keep = Array.isArray(old) ? (old as FishSpec[]).filter((f) => f && typeof f.name === 'string' && known.has(f.variety)).map(({ name, variety, seed, len }) => ({ name, variety, seed, len })) : [];
    this.game.start(keep.length > 1 ? keep : STARTERS);
  }
  private save() { try { localStorage.setItem(STORE, JSON.stringify(this.game.save())); this.saved = true; } catch { this.saved = false; } this.lastSave = performance.now(); }

  // ---------- อินพุต ----------
  private at(e: PointerEvent): Pt { const r = this.canvas.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * this.world.w, y: (1 - (e.clientY - r.top) / r.height) * this.world.h }; }
  private bind() {
    const c = this.canvas, on = <K extends string>(t: EventTarget, k: K, f: (e: never) => void) => { t.addEventListener(k, f as EventListener); this.off.push(() => t.removeEventListener(k, f as EventListener)); };
    let lastT = 0, moved = 0;
    on(c, 'pointerdown', (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      const p = this.at(e); moved = 0; lastT = e.timeStamp;
      Object.assign(this.world.pointer, p, { inside: true, still: 0, vx: 0, vy: 0 });
      if (this.mode === 'draw') { this.stroke = [p]; this.world.formation = null; this.prediction = null; this.emit(); }
    });
    on(c, 'pointermove', (e: PointerEvent) => {
      const q = this.world.pointer;
      for (const ev of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
        const p = this.at(ev), dt = Math.max(0.004, (ev.timeStamp - lastT) / 1000), dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy);
        lastT = ev.timeStamp;
        if (!q.inside || d > 5) { Object.assign(q, p, { inside: true, still: 0 }); continue; }
        q.vx += (dx / dt - q.vx) * 0.4; q.vy += (dy / dt - q.vy) * 0.4; q.x = p.x; q.y = p.y; q.inside = true; q.still = 0; moved += d;
        if (this.stroke) { const l = this.stroke[this.stroke.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) > 0.05) this.stroke.push(p); }
        if (d > 0.01) this.world.drops.push({ x: p.x, y: p.y, r: 0.16, s: Math.min(0.14, d * (e.buttons ? 0.8 : 0.35)) });
      }
    });
    on(c, 'pointerup', (e: PointerEvent) => {
      if (this.stroke) this.finishStroke();
      else if (moved < 0.35) {
        const p = this.at(e), f = this.world.fishAt(p.x, p.y);
        if (f) this.selected = f.id; else { this.selected = null; this.feedAt(p.x, p.y); }
        this.emit();
      }
      if (e.pointerType !== 'mouse') this.world.pointer.inside = false;
    });
    on(c, 'pointercancel', () => { this.stroke = null; this.world.pointer.inside = false; this.emit(); });
    on(c, 'pointerleave', () => { this.world.pointer.inside = false; });
    on(window, 'resize', () => this.fit());
    on(window, 'pagehide', () => this.save());
    on(document, 'visibilitychange', () => { if (document.hidden) this.save(); });
    on(c, 'webglcontextlost', (e: Event) => e.preventDefault());
    on(c, 'webglcontextrestored', () => { this.renderer = new Renderer(c); });
  }
  private finishStroke() {
    const s = this.stroke!; this.stroke = null;
    let len = 0; for (let i = 1; i < s.length; i++) len += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y);
    if (len > 2) {
      // แกน y ของบ่อชี้ขึ้น แต่โมเดลเทรนด้วยพิกัดจอที่ชี้ลง
      this.prediction = classify(this.model, s.map((p) => ({ x: p.x, y: -p.y })));
      const { name, prob } = this.prediction;
      if (name !== 'other' && prob >= MIN_CONFIDENCE) this.arrange(name);
    }
    this.emit();
  }

  // ---------- ลูปหลัก ----------
  private fit() {
    const r = this.canvas.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2) * this.quality;
    const w = Math.max(2, Math.round(r.width * k)), h = Math.max(2, Math.round(r.height * k));
    if (!r.width || (w === this.canvas.width && h === this.canvas.height)) return;
    const before = this.canvas.width / this.canvas.height;
    this.canvas.width = w; this.canvas.height = h;
    if (Math.abs(before - w / h) > 0.01 || !this.world.pads.length) { this.world.resize(r.width / r.height); this.game.placeEggs(); }
  }
  /** เครื่องช้าให้ลดความละเอียดภาพ เพื่อคงความลื่น */
  private tune(ms: number) {
    if (ms > 1500) return; // เพิ่งกลับมาที่แท็บ
    this.frames++; this.spent += ms;
    if (this.frames < 40) return;
    const avg = this.spent / this.frames; this.frames = 0; this.spent = 0; this.fps = Math.round(1000 / avg);
    if (avg > 22 && this.quality > 0.4) { this.quality = Math.max(0.4, this.quality * 0.82); this.fit(); }
  }
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const ms = this.last ? now - this.last : 16; this.last = now;
    this.tune(ms);
    const dt = this.paused ? 0 : Math.min(ms / 1000, 0.1), st = this.station, w = this.world;
    if (dt) {
      const steps = Math.ceil(dt / (1 / 50)); for (let i = 0; i < steps; i++) w.step(dt / steps);
      w.rain += ((this.rainOn ? 1 : 0) - w.rain) * Math.min(1, dt * 0.9);
      let hours = dt * HOURS_PER_SECOND * (this.fast ? FAST : 1);
      if (this.jump > 0) { const j = Math.min(this.jump, dt * Math.max(1.2, this.jump * 0.9)); this.jump -= j; if (this.jump < 0.01) this.jump = 0; hours += j; }
      this.pendingHours += hours;
      if (this.pendingHours > 0.01) {
        st.controls.fish = this.biomass(); st.advance(this.pendingHours);
        this.game.advance(this.pendingHours, st.water.oxygen, st.water.ammonia); this.pendingHours = 0;
        if (this.selected !== null && !this.game.find(this.selected)) this.selected = null;
      }
    }
    w.stress = Math.min(1, Math.max(0, (5 - st.water.oxygen) / 2.5));
    this.renderer.render(w, dt, { hour: st.hour, murk: Math.min(1, Math.max(0, (st.water.ammonia - 0.3) / 1.2)), selected: this.selected, stroke: this.stroke ? this.trail(this.stroke) : [] });
    if (now - this.lastSave > 5000) this.save();
    if (now - this.lastEmit > 300) this.emit();
  };
  private trail(s: Pt[]) {
    const out: Pt[] = []; let prev = s[0]; out.push(prev);
    for (const p of s) { const d = Math.hypot(p.x - prev.x, p.y - prev.y); for (let k = 0.07; k <= d; k += 0.07) out.push({ x: prev.x + ((p.x - prev.x) * k) / d, y: prev.y + ((p.y - prev.y) * k) / d }); prev = p; }
    return out.slice(-420);
  }
  destroy() { this.save(); cancelAnimationFrame(this.raf); this.off.forEach((f) => f()); this.sound.stop(); }
}
