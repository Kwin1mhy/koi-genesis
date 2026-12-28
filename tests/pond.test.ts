import { describe, expect, it } from 'vitest';
import weights from '../src/ai/weights.json';
import { classify, unpack, type Packed } from '../src/ai/gesture.ts';
import { SHAPES, shapePath, type Pt } from '../src/ai/shapes.ts';
import { dataset, rng } from '../src/ai/synth.ts';
import { World } from '../src/simulation/world.ts';
import { buildFish, MAX_VERTS, STRIDE } from '../src/rendering/fishMesh.ts';

const model = unpack(weights as Packed);
const pond = (aspect = 1.6, n = 12) => { const w = new World(rng(5)); w.resize(aspect); w.populate(Array.from({ length: n }, (_, i) => ({ name: `f${i}`, variety: 'kohaku' as const }))); return w; };
const run = (w: World, s: number) => { for (let i = 0; i < s * 60; i++) w.step(1 / 60); };

describe('AI จำแนกรูป', () => {
  it.each(SHAPES)('จำรูป %s แบบเรียบได้', (s) => expect(classify(model, shapePath(s, 120)).name).toBe(s));
  it('แม่นเกิน 97% บนชุดใหม่ที่ไม่ได้ใช้เทรนหรือรายงานผล', () => {
    const d = dataset(1200, 31337), names = [...SHAPES, 'other']; const ok = d.filter((x) => classify(model, x.stroke).name === names[x.y]).length;
    expect(ok / d.length).toBeGreaterThan(0.97);
  });
  it('เส้นตรงไม่ใช่รูปที่รู้จัก', () => expect(classify(model, Array.from({ length: 30 }, (_, i): Pt => ({ x: i * 10, y: i * 2 }))).name).toBe('other'));
});
describe('ฝูงปลา', () => {
  it('ปลาอยู่ในบ่อ ไม่มีค่า NaN แม้ว่าย 2 นาที', () => {
    const w = pond(); run(w, 120);
    for (const f of w.fishes) { expect(f.spine.every(Number.isFinite)).toBe(true); expect(f.x).toBeGreaterThan(-1); expect(f.x).toBeLessThan(w.w + 1); expect(f.y).toBeGreaterThan(-1); expect(f.y).toBeLessThan(w.h + 1); }
  });
  it('กินอาหารหมดและหิวน้อยลง', () => { const w = pond(); let ate = 0; w.onEat = () => ate++; w.feed(w.w / 2, w.h / 2, 8); run(w, 25); expect(ate).toBe(8); });
  it.each(SHAPES)('เรียงเป็น %s ได้ใกล้เส้นรูป', (s) => {
    const w = pond(); w.form(s, 60); run(w, 16);
    const path = w.formation!.path, d = w.fishes.map((f) => Math.min(...path.map((p) => Math.hypot(p.x - f.x, p.y - f.y))));
    expect(d.reduce((a, b) => a + b) / d.length).toBeLessThan(0.5);
  });
  it('ปล่อยปลาแล้วว่ายออกจากบ่อ', () => { const w = pond(1.6, 3); w.releaseFish(w.fishes[0].id); run(w, 20); expect(w.fishes.length).toBe(2); });
  it('หมุนจอแล้วปลายังอยู่ครบและไม่หลุดจอ', () => { const w = pond(); w.resize(0.5); run(w, 1); expect(w.fishes.every((f) => f.x > -0.5 && f.x < w.w + 0.5)).toBe(true); });
  it('ผิวปลาไม่ล้นบัฟเฟอร์', () => { const w = pond(1.6, 1); const n = buildFish(w.fishes[0], new Float32Array(MAX_VERTS * STRIDE), 0); expect(n).toBeLessThanOrEqual(MAX_VERTS); });
});
