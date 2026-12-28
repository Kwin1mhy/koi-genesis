import { rng } from '../ai/synth.ts';
import { predict, train, type Forecaster, type Point } from './forecast.ts';
import { LOW_OXYGEN, initialWater, read, simulateHistory, stepWater, type Controls, type Reading, type Water } from './water.ts';

const KEEP = 48;
export type Advice = { level: 'ok' | 'warn' | 'bad'; text: string; action?: 'pump' };

/** สถานีตรวจน้ำ: เดินนาฬิกาของบ่อ เก็บประวัติ และเรียกโมเดลพยากรณ์ทุกชั่วโมงจำลอง */
export class Station {
  water: Water;
  history: Reading[] = [];
  model: Forecaster;
  forecast: Point[] = [];
  controls: Controls = { aerator: true, rain: 0, fish: 14 };
  private rnd = rng(2570);

  constructor(startHour = 9) {
    this.model = train(simulateHistory(120, rng(42)));
    this.water = initialWater(startHour);
    this.restart(startHour);
  }
  /** จำลองย้อนหลัง 48 ชั่วโมงให้มีประวัติพอพยากรณ์ */
  restart(hour: number) { this.history = []; this.water = initialWater(hour - KEEP); this.advance(KEEP); }
  get hour() { return this.water.hour; }
  feed(n: number) { this.water.feedLoad += n; }

  advance(hours: number) {
    let left = hours;
    while (left > 1e-9) {
      const next = Math.floor(this.water.hour + 1e-6) + 1, dt = Math.min(left, 0.25, next - this.water.hour);
      this.water = stepWater(this.water, this.controls, dt, this.rnd); left -= dt;
      if (this.water.hour >= next - 1e-6) {
        this.water.hour = next;
        this.history.push(read(this.water, this.controls, this.rnd));
        if (this.history.length > KEEP + 1) this.history.shift();
      }
    }
    this.refresh();
  }
  /** จำนวนชั่วโมงจนถึงเวลานั้นครั้งถัดไป */
  until(clock: number) { const d = (((clock - this.water.hour) % 24) + 24) % 24; return d < 0.05 ? 24 : d; }
  refresh() { if (this.history.length > 24) this.forecast = predict(this.model, this.history, this.controls.aerator); }

  advice(): Advice {
    const now = this.water.oxygen, low = this.forecast.reduce((a, b) => (b.value < a.value ? b : a));
    const clock = `${String(((low.hour % 24) + 24) % 24).padStart(2, '0')}:00 น.`;
    if (now < LOW_OXYGEN) return this.controls.aerator
      ? { level: 'bad', text: `ออกซิเจนต่ำกว่า ${LOW_OXYGEN} mg/L ทั้งที่ปั๊มทำงานอยู่ ควรงดให้อาหารหรือลดจำนวนปลา` }
      : { level: 'bad', text: `ออกซิเจนต่ำกว่า ${LOW_OXYGEN} mg/L แล้ว ปลาเริ่มเฉื่อยและลอยขึ้นผิวน้ำ`, action: 'pump' };
    if (low.value < LOW_OXYGEN) {
      if (this.controls.aerator) return { level: 'warn', text: `คาดว่าจะต่ำสุด ${low.value.toFixed(1)} mg/L ราว ${clock} ควรงดอาหารมื้อถัดไป` };
      const alt = Math.min(...predict(this.model, this.history, true).map((p) => p.value));
      return { level: 'warn', text: `คาดว่าจะลดเหลือ ${low.value.toFixed(1)} mg/L ราว ${clock} ถ้าเปิดปั๊มตอนนี้ จุดต่ำสุดจะอยู่ที่ราว ${alt.toFixed(1)} mg/L`, action: 'pump' };
    }
    return { level: 'ok', text: `12 ชั่วโมงข้างหน้าคาดว่าไม่ต่ำกว่า ${low.value.toFixed(1)} mg/L น้ำอยู่ในเกณฑ์ดี` };
  }
}
