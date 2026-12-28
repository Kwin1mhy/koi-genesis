/**
 * แบบจำลองคุณภาพน้ำรายชั่วโมง (ข้อมูลจำลอง ไม่ใช่เซ็นเซอร์จริง)
 * ออกซิเจนเปลี่ยนตาม: การเติมจากอากาศ + สังเคราะห์แสง - การหายใจของปลาและจุลินทรีย์
 */
export interface Controls { aerator: boolean; rain: number; fish: number }
export interface Water { hour: number; temp: number; oxygen: number; ph: number; ammonia: number; feedLoad: number; weather: number }
export interface Reading { hour: number; temp: number; oxygen: number; ph: number; ammonia: number; feed: number; aerator: number; rain: number; fish: number }

/** เกณฑ์ออกซิเจนที่บ่อนี้ใช้เตือน (mg/L) */
export const LOW_OXYGEN = 5;
export const initialWater = (hour = 9): Water => ({ hour, temp: 27, oxygen: 6.4, ph: 7.4, ammonia: 0.12, feedLoad: 0, weather: 0 });

export const lightAt = (hour: number) => Math.max(0, Math.sin((Math.PI * ((((hour % 24) + 24) % 24) - 6)) / 12));
/** ค่าอิ่มตัวของออกซิเจนในน้ำจืด (สมการพหุนามโดยประมาณ) */
export const saturation = (t: number) => 14.652 - 0.41022 * t + 0.007991 * t * t - 0.000077774 * t * t * t;

const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(Math.PI * 2 * r());
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function stepWater(w: Water, c: Controls, dt: number, rnd: () => number): Water {
  const sq = Math.sqrt(dt), light = lightAt(w.hour) * (1 - 0.7 * c.rain) * clamp(1 + 0.25 * w.weather, 0.4, 1.3);
  const weather = w.weather - 0.04 * w.weather * dt + 0.22 * sq * gauss(rnd);
  const goal = 26.6 + 3.6 * light + 0.8 * w.weather - 2.4 * c.rain;
  const temp = w.temp + (goal - w.temp) * 0.14 * dt;
  const warm = 1.07 ** (temp - 28);
  const reair = 0.055 + (c.aerator ? 0.24 : 0) + 0.12 * c.rain;
  const respire = (0.16 + 0.021 * c.fish * (1 + 0.5 * Math.min(1.5, w.feedLoad / 20))) * warm;
  const oxygen = clamp(w.oxygen + (reair * (saturation(temp) - w.oxygen) + 0.72 * light - respire) * dt + 0.05 * sq * gauss(rnd), 0.4, 14);
  const ammonia = clamp(w.ammonia + (0.0011 * c.fish + 0.0028 * w.feedLoad - 0.12 * w.ammonia * (oxygen / (oxygen + 1.5))) * dt, 0.01, 4);
  const ph = w.ph + (7.15 + 0.75 * light - 0.25 * c.rain - w.ph) * 0.16 * dt + 0.008 * sq * gauss(rnd);
  return { hour: w.hour + dt, temp, oxygen, ph, ammonia, feedLoad: w.feedLoad * 0.8 ** dt, weather };
}

export const read = (w: Water, c: Controls, rnd: () => number): Reading => ({
  hour: Math.round(w.hour), temp: w.temp + 0.06 * gauss(rnd), oxygen: w.oxygen + 0.07 * gauss(rnd), ph: w.ph + 0.015 * gauss(rnd), ammonia: Math.max(0, w.ammonia + 0.006 * gauss(rnd)),
  feed: w.feedLoad, aerator: c.aerator ? 1 : 0, rain: c.rain, fish: c.fish,
});

/** ประวัติจำลองสำหรับเทรน: สุ่มฝน ปั๊มดับ จำนวนปลา และมื้ออาหาร */
export function simulateHistory(days: number, rnd: () => number): Reading[] {
  let w = initialWater(0), c: Controls = { aerator: true, rain: 0, fish: 14 };
  const out: Reading[] = [];
  for (let h = 0; h < days * 24; h++) {
    if (rnd() < (c.aerator ? 1 / 40 : 1 / 16)) c = { ...c, aerator: !c.aerator };
    if (rnd() < (c.rain ? 1 / 4 : 1 / 45)) c = { ...c, rain: c.rain ? 0 : 1 };
    if (rnd() < 1 / 72) c = { ...c, fish: 5 + Math.floor(rnd() * 18) };
    if (h % 24 === 8 || h % 24 === 16 || rnd() < 0.03) w.feedLoad += 8 + rnd() * 22;
    for (let k = 0; k < 4; k++) w = stepWater(w, c, 0.25, rnd);
    out.push(read(w, c, rnd));
  }
  return out;
}
