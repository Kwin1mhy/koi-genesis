import { VARIETIES, type Rarity, type VarietyId } from '../content/varieties.ts';

export const PRICE = 100;
/** โอกาสต่อระดับ แสดงให้ผู้เล่นเห็นตรงกับที่ใช้จริง */
export const RATES: [number, number, number, number] = [0.6, 0.28, 0.095, 0.025];
/** สุ่มครบทุก 10 ครั้งโดยไม่ได้ระดับ 2 ขึ้นไป การันตีหายากมากขึ้นไป */
export const PITY = 10;

export function draw(sincePity: number, rnd: () => number): { variety: VarietyId; rarity: Rarity; sincePity: number } {
  const sure = sincePity + 1 >= PITY;
  let r = rnd() * (sure ? RATES[2] + RATES[3] : 1), k = sure ? 2 : 0;
  while (k < 3 && r >= RATES[k]) { r -= RATES[k]; k++; }
  const rarity = k as Rarity, pool = VARIETIES.filter((v) => v.rarity === rarity);
  return { variety: pool[Math.floor(rnd() * pool.length)].id, rarity, sincePity: rarity >= 2 ? 0 : sincePity + 1 };
}
