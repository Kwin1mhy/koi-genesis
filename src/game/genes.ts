/** พันธุกรรม: ลูกได้สายพันธุ์จากพ่อหรือแม่ มีโอกาสข้ามเป็นสายพันธุ์ใหม่ตามสูตร หรือกลายพันธุ์ */
import type { Fish, FishSpec } from '../simulation/world.ts';
import { VARIETIES, type Rarity, type VarietyId } from '../content/varieties.ts';

const CROSS: [VarietyId, VarietyId, VarietyId, number][] = [
  ['kohaku', 'asagi', 'sanke', 0.3], ['karashi', 'asagi', 'chagoi', 0.3], ['sanke', 'karashi', 'ogon', 0.2], ['kohaku', 'chagoi', 'showa', 0.2],
  ['kohaku', 'platinum', 'tancho', 0.25], ['ogon', 'asagi', 'platinum', 0.25], ['showa', 'karashi', 'kiutsuri', 0.25],
  ['ogon', 'kohaku', 'kujaku', 0.15], ['sanke', 'asagi', 'goshiki', 0.12], ['showa', 'asagi', 'karasu', 0.15],
  ['kujaku', 'kiutsuri', 'dragon', 0.1], ['karasu', 'platinum', 'moon', 0.1], ['goshiki', 'tancho', 'opal', 0.1],
];
/** โอกาสกลายพันธุ์รวม แบ่งตามระดับความหายาก */
const MUTATE: Record<Rarity, number> = { 0: 0.02, 1: 0.02, 2: 0.009, 3: 0.001 };

export function odds(a: VarietyId, b: VarietyId): { id: VarietyId; p: number }[] {
  const out = new Map<VarietyId, number>(), put = (id: VarietyId, p: number) => out.set(id, (out.get(id) ?? 0) + p);
  let rest = 1;
  for (const [x, y, z, p] of CROSS) if ((x === a && y === b) || (x === b && y === a)) { put(z, p); rest -= p; }
  for (const v of VARIETIES) { const p = MUTATE[v.rarity] / VARIETIES.filter((q) => q.rarity === v.rarity).length; put(v.id, p); rest -= p; }
  put(a, rest / 2); put(b, rest / 2);
  return [...out].map(([id, p]) => ({ id, p })).sort((x, y) => y.p - x.p);
}

export function pick<T extends { p: number }>(list: T[], r: number): T { for (const q of list) { r -= q.p; if (r < 0) return q; } return list[list.length - 1]; }

type Parent = Pick<Fish, 'variety' | 'adultLen' | 'lifespan' | 'bold' | 'gen' | 'name'>;
/** ลักษณะต่อเนื่อง (ขนาด อายุขัย ความกล้า) = ค่าเฉลี่ยพ่อแม่ + ความผันแปร */
export function child(mom: Parent, dad: Parent, name: string, rnd: () => number): FishSpec {
  const blend = (a: number, b: number, spread: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, (a + b) / 2 + (rnd() + rnd() - 1) * spread));
  return {
    name, variety: pick(odds(mom.variety, dad.variety), rnd()).id, seed: rnd() * 100, age: 0, hunger: 0.3, sex: rnd() < 0.5 ? 'f' : 'm',
    adultLen: blend(mom.adultLen, dad.adultLen, 0.35, 1.5, 2.9), lifespan: blend(mom.lifespan, dad.lifespan, 5, 12, 40), bold: blend(mom.bold, dad.bold, 0.3, 0, 1),
    gen: Math.max(mom.gen, dad.gen) + 1, parents: [mom.name, dad.name],
  };
}
