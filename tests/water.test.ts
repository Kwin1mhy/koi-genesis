import { describe, expect, it } from 'vitest';
import { rng } from '../src/ai/synth.ts';
import { solve, train } from '../src/water/forecast.ts';
import { Station } from '../src/water/station.ts';
import { initialWater, saturation, simulateHistory, stepWater } from '../src/water/water.ts';

describe('แบบจำลองน้ำ', () => {
  it('ค่าอิ่มตัวออกซิเจนใกล้ค่ามาตรฐาน 7.8 mg/L ที่ 28°C', () => expect(saturation(28)).toBeCloseTo(7.8, 0));
  it('ปิดปั๊มข้ามคืนแล้วออกซิเจนต่ำกว่าตอนเปิดปั๊ม', () => {
    const run = (aerator: boolean) => { const r = rng(3); let w = initialWater(18); for (let i = 0; i < 48; i++) w = stepWater(w, { aerator, rain: 0, fish: 14 }, 0.25, r); return w.oxygen; };
    expect(run(false)).toBeLessThan(run(true) - 1);
  });
  it('ให้อาหารแล้วแอมโมเนียเพิ่ม', () => {
    const run = (feedLoad: number) => { const r = rng(3); let w = { ...initialWater(9), feedLoad }; for (let i = 0; i < 16; i++) w = stepWater(w, { aerator: true, rain: 0, fish: 14 }, 0.25, r); return w.ammonia; };
    expect(run(40)).toBeGreaterThan(run(0));
  });
});
describe('โมเดลพยากรณ์', () => {
  it('แก้สมการเชิงเส้นถูกต้อง', () => { const x = solve([[2, 1], [1, 3]], [5, 10]); expect(x[0]).toBeCloseTo(1); expect(x[1]).toBeCloseTo(3); });
  it('ชนะ baseline ทั้งสองแบบบนข้อมูลที่ไม่เคยเห็น หลาย seed', () => {
    for (const s of [42, 7, 123]) { const { report: r } = train(simulateHistory(120, rng(s))); console.log(s, JSON.stringify({ ...r, byHorizon: undefined })); expect(r.mae).toBeLessThan(r.persistence); expect(r.mae).toBeLessThan(r.seasonal); expect(r.coverage).toBeGreaterThan(0.8); }
  });
  it('สถานีเตือนเมื่อปิดปั๊มก่อนค่ำ และแนะนำให้เปิด', () => {
    const s = new Station(9); s.advance(9); const before = s.advice(); s.controls.aerator = false; s.refresh();
    console.log(s.water.oxygen, before.text, '|', s.advice().text); expect(s.advice().action).toBe('pump');
  });
  it('เวลาเดินตรงและข้ามเวลาได้', () => { const s = new Station(9); s.advance(s.until(22)); expect(s.hour % 24).toBeCloseTo(22, 3); expect(s.history.length).toBe(49); });
});
