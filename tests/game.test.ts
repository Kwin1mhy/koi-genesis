import { describe, expect, it } from 'vitest';
import { rng } from '../src/ai/synth.ts';
import { draw, PITY, RATES } from '../src/game/gacha.ts';
import { Game, HATCH_HOURS, stageOf, valid } from '../src/game/game.ts';
import { odds } from '../src/game/genes.ts';
import { VARIETIES, varietyOf } from '../src/content/varieties.ts';
import { World, type FishSpec } from '../src/simulation/world.ts';

const make = (specs: FishSpec[], seed = 5) => { const w = new World(rng(seed)); w.resize(1.6); const g = new Game(w, rng(seed + 1)); g.start(specs); return g; };
const F: FishSpec = { name: 'แม่', variety: 'kohaku', sex: 'f', age: 4, lifespan: 20, hunger: 0.2 }, M: FishSpec = { ...F, name: 'พ่อ', variety: 'ogon', sex: 'm' };
const fed = (g: Game, h: number, o2 = 7) => { for (let i = 0; i < h; i++) { g.world.fishes.forEach((f) => (f.hunger = Math.min(f.hunger, 0.3))); g.advance(1, o2, 0.1); } };

describe('ชีวิตปลา', () => {
  it('ลูกปลาโตขึ้นตามอายุจนเต็มวัย', () => { const g = make([{ ...F, age: 0 }]), f = g.world.fishes[0], l = f.len; expect(stageOf(f)).toBe('fry'); fed(g, 80); expect(stageOf(f)).toBe('adult'); expect(f.len).toBeGreaterThan(l * 3); });
  it('ตายเมื่อหมดอายุขัย และหายไปจากบ่อ', () => { const g = make([{ ...F, age: 19.5 }]); fed(g, 24); expect(g.world.fishes[0].dying).toBeGreaterThan(0); for (let i = 0; i < 700; i++) g.world.step(1 / 60); expect(g.world.fishes.length).toBe(0); expect(g.lost).toBe(1); });
  it('อดอาหารแล้วตาย แต่ไม่ใช่ภายในวันเดียว', () => { const g = make([F]); g.advance(24, 7, 0.1); expect(g.alive().length).toBe(1); g.advance(72, 7, 0.1); expect(g.alive().length).toBe(0); expect(g.notes.some((n) => n.text.includes('ขาดอาหาร'))).toBe(true); });
  it('ออกซิเจนต่ำทำให้สุขภาพแย่ลง', () => { const g = make([F]); fed(g, 6, 2); expect(g.world.fishes[0].health).toBeLessThan(80); });
});
describe('ผสมพันธุ์', () => {
  it('ผู้กับเมียวางไข่แล้วฟักเป็นลูก ชื่อพ่อแม่ถูกต้อง', () => {
    const g = make([F, M]), [a, b] = g.world.fishes; expect(g.pair(a.id, b.id)).toBeNull(); fed(g, 3); expect(g.eggs.length).toBe(1); expect(g.world.eggs.length).toBe(1);
    fed(g, HATCH_HOURS + 1); const kids = g.alive().filter((f) => f.gen === 2); expect(kids.length).toBeGreaterThanOrEqual(2); expect(kids[0].parents).toEqual(['แม่', 'พ่อ']); expect(kids[0].age).toBeLessThan(1);
  });
  it('เพศเดียวกัน ยังไม่โต หรือเพิ่งผสม ทำไม่ได้', () => {
    const g = make([F, { ...F }, { ...M, age: 1 }, M]), [a, b, c, d] = g.world.fishes;
    expect(g.pair(a.id, b.id)).toContain('ตัวผู้'); expect(g.pair(a.id, c.id)).toContain('ยังไม่โต'); g.pair(a.id, d.id); fed(g, 3); expect(g.pair(a.id, d.id)).toContain('พักอยู่');
  });
  it('โอกาสสายพันธุ์ลูกรวมกันเท่ากับ 100% ทุกคู่', () => { for (const a of VARIETIES) for (const b of VARIETIES) { const o = odds(a.id, b.id); expect(o.reduce((s, q) => s + q.p, 0)).toBeCloseTo(1); expect(o.every((q) => q.p > 0)).toBe(true); } });
  it('ปลาไม่เกินความจุบ่อ', () => { const g = make([...Array(23)].map((_, i) => (i % 2 ? M : F))); g.pair(g.world.fishes[0].id, g.world.fishes[1].id); fed(g, 20); expect(g.alive().length).toBeLessThanOrEqual(24); });
});
describe('สุ่มปลา', () => {
  it('ความถี่จริงตรงกับโอกาสที่แสดง', () => { const r = rng(9), n = [0, 0, 0, 0], N = 40000; for (let i = 0; i < N; i++) n[draw(0, r).rarity]++; n.forEach((c, i) => expect(Math.abs(c / N - RATES[i])).toBeLessThan(0.01)); });
  it('การันตีหายากมากขึ้นไปภายใน 10 ครั้ง', () => { const r = rng(3); let p = 0, gap = 0; for (let i = 0; i < 5000; i++) { const d = draw(p, r); p = d.sincePity; gap = d.rarity >= 2 ? 0 : gap + 1; expect(gap).toBeLessThan(PITY); } });
  it('หักเหรียญ ได้ปลา และสายพันธุ์ใหม่เข้าสมุด', () => { const g = make([F, M]), before = g.coins, r = g.pull(); if (typeof r === 'string') throw Error(r); expect(g.coins).toBe(before - 100 + (r.fresh ? 50 : 0)); expect(g.album).toContain(r.fish.variety); });
  it('เหรียญหมดแล้วสุ่มไม่ได้ ยกเว้นปลาเหลือไม่ถึง 2 ตัว', () => { const g = make([F, M]); g.coins = 0; expect(typeof g.pull()).toBe('string'); const h = make([F]); h.coins = 0; expect(typeof h.pull()).toBe('object'); });
});
describe('บันทึกเกม', () => {
  it('บันทึกแล้วโหลดได้ครบ รวมไข่', () => {
    const g = make([F, M]); g.pair(g.world.fishes[0].id, g.world.fishes[1].id); fed(g, 3); const s = JSON.parse(JSON.stringify(g.save())); expect(valid(s)).toBe(true);
    const w = new World(rng(1)); w.resize(1.6); const h = new Game(w, rng(2)); h.load(s); expect(h.save()).toEqual(s); expect(w.eggs.length).toBe(1);
  });
  it('ข้อมูลเสียถูกปฏิเสธ', () => { for (const bad of [null, {}, { v: 2 }, { ...make([F]).save(), fish: [{ name: 'x', variety: 'zzz' }] }]) expect(valid(bad)).toBe(false); });
});
it('เล่นปกติ 30 วัน: ให้อาหารวันละสองครั้ง บ่อยังมีชีวิต', () => {
  const g = make([F, M, { ...F, variety: 'asagi' }, { ...M, variety: 'sanke' }, { ...F, variety: 'karashi' }, { ...M, variety: 'kohaku' }]); let max = 0;
  for (let d = 0; d < 30; d++) {
    for (let k = 0; k < 2; k++) { g.alive().forEach((f) => (f.hunger = Math.max(0, f.hunger - 0.5))); g.advance(12, 6.5, 0.2); }
    const ok = g.alive().filter((f) => !g.unfit(f)), a = ok.find((f) => f.sex === 'f'), b = ok.find((f) => f.sex === 'm'); if (a && b && g.alive().length < 14) g.pair(a.id, b.id); max = Math.max(max, g.alive().length);
  }
  console.log('30 วัน', { มีชีวิต: g.alive().length, สูงสุด: max, เกิด: g.born, เหรียญ: g.coins, รุ่น: Math.max(...g.alive().map((f) => f.gen)), สมุด: g.album.map((i) => varietyOf(i).name).join(',') });
  expect(g.alive().length).toBeGreaterThan(3); expect(g.born).toBeGreaterThan(5);
});
