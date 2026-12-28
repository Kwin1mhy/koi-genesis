import { CLASSES, LABEL } from '../ai/shapes.ts';
import { useState } from 'react';
import { PITY, PRICE, RATES } from '../game/gacha.ts';
import { CAPACITY, FEEDER_PRICE, STAGE } from '../game/game.ts';
import { odds } from '../game/genes.ts';
import { aiMetrics, FAST, type FishView, type Pond, type Snapshot } from '../app/controller.ts';
import { RARITY, VARIETIES, varietyOf, type Rarity, type VarietyId } from '../content/varieties.ts';
import { OxygenChart } from './OxygenChart.tsx';

const hhmm = (h: number) => `${String(Math.floor(((h % 24) + 24) % 24)).padStart(2, '0')}:00`;
const pct = (p: number) => (p >= 0.0995 ? `${Math.round(p * 100)}%` : `${(p * 100).toFixed(p < 0.001 ? 2 : 1)}%`);
const SEX = { f: 'ตัวเมีย', m: 'ตัวผู้' };
/** ลายตัวอย่างของแต่ละสายพันธุ์ในสมุด */
const SHOW_SEED: Partial<Record<VarietyId, number>> = { kohaku: 12.2, sanke: 77.1, showa: 41.7 };

export const Photo = ({ pond, v, seed, hidden }: { pond: Pond; v: VarietyId; seed?: number; hidden?: boolean }) =>
  <img className={hidden ? 'photo shade' : 'photo'} src={pond.photo(v, seed ?? SHOW_SEED[v] ?? 12.2)} alt="" width="400" height="160" />;
export const Tag = ({ r }: { r: Rarity }) => <span className={`tag r${r}`}>{RARITY[r]}</span>;

export function FishPanel({ s, pond }: { s: Snapshot; pond: Pond }) {
  const f = s.fish.find((q) => q.id === s.selected), live = s.fish.filter((q) => !q.dying && !q.leaving), [mate, setMate] = useState<number | null>(null);
  return (
    <>
      {f && !f.dying ? <Profile key={f.id} f={f} s={s} pond={pond} mate={mate} setMate={setMate} /> : <p>แตะปลาในบ่อหรือเลือกจากรายชื่อ เพื่อดูประวัติ ตั้งชื่อ และจับคู่ผสมพันธุ์</p>}
      {s.eggs.map((e, i) => <p key={i} className="advice">ไข่ {e.n} ฟองของ{e.mom}กับ{e.dad} จะฟักในอีก {Math.max(1, Math.ceil(e.left))} ชั่วโมงในเกม</p>)}
      <h3>ปลาในบ่อ {live.length} จาก {CAPACITY} ตัว</h3>
      <ul className="list">{live.map((q) => <li key={q.id}><button aria-pressed={q.id === s.selected} onClick={() => { setMate(null); pond.select(q.id); }}><Photo pond={pond} v={q.variety} seed={q.seed} /><span>{q.name || 'ไม่มีชื่อ'}<small className={q.health < 50 || q.hunger > 0.85 ? 'alarm' : ''}>{q.health < 50 ? 'สุขภาพแย่' : q.hunger > 0.85 ? 'หิวมาก' : `${STAGE[q.stage]} ${SEX[q.sex]}`}</small></span></button></li>)}</ul>
      <h3>เหตุการณ์ในบ่อ</h3>
      {s.notes.length ? <ul className="notes">{s.notes.slice(0, 12).map((n, i) => <li key={i}><b>วันที่ {n.day}</b>{n.text}</li>)}</ul> : <p className="dim">ยังไม่มีเหตุการณ์</p>}
    </>
  );
}

function Profile({ f, s, pond, mate, setMate }: { f: FishView; s: Snapshot; pond: Pond; mate: number | null; setMate: (n: number | null) => void }) {
  const v = varietyOf(f.variety), days = Math.floor(f.age), [sure, setSure] = useState(false);
  const others = s.fish.filter((q) => q.sex !== f.sex && !q.dying && !q.leaving), ready = others.filter((q) => !q.unfit), m = ready.find((q) => q.id === mate) ?? null;
  return (
    <section className="card">
      <Photo pond={pond} v={f.variety} seed={f.seed} />
      <div><label htmlFor="fish-name">ชื่อปลา</label><input id="fish-name" value={f.name} maxLength={24} autoComplete="off" onChange={(e) => pond.rename(f.id, e.target.value)} /></div>
      <h3>{v.name} <Tag r={v.rarity} /></h3>
      <p>{v.note}</p>
      <p>{STAGE[f.stage]} {SEX[f.sex]} รุ่นที่ {f.gen}{f.parents ? ` ลูกของ${f.parents[0]}กับ${f.parents[1]}` : ''}</p>
      <Meter label="อายุ" value={f.age / f.lifespan} text={`${days} จากราว ${Math.round(f.lifespan)} วัน`} tone="age" />
      <Meter label="สุขภาพ" value={f.health / 100} text={`${Math.round(f.health)}`} tone="ok" />
      <Meter label="ความอิ่ม" value={1 - f.hunger} text={f.hunger > 0.85 ? 'หิวมาก' : f.hunger > 0.5 ? 'เริ่มหิว' : 'อิ่ม'} />
      <h3>ผสมพันธุ์</h3>
      {f.unfit ? <p className="dim">{f.unfit}</p> : s.courting ? <p className="dim">กำลังมีคู่ว่ายเกี้ยวกันอยู่ รอให้วางไข่ก่อน</p> : !ready.length ? <p className="dim">ยังไม่มี{SEX[f.sex === 'f' ? 'm' : 'f']}ที่พร้อม {others[0]?.unfit ? `(${others[0].name}: ${others[0].unfit})` : 'ลองสุ่มปลาเพิ่ม'}</p> : (
        <>
          <p className="dim">เลือกคู่ให้{f.name}</p>
          <div className="mates">{ready.map((q) => <button key={q.id} aria-pressed={q.id === mate} onClick={() => setMate(q.id)}><Photo pond={pond} v={q.variety} seed={q.seed} /><span>{q.name}</span></button>)}</div>
          {m && <><p className="dim">โอกาสของลูกแต่ละตัว</p><ul className="odds">{odds(f.variety, m.variety).slice(0, 4).map(({ id, p }) => { const known = s.album.includes(id); return <li key={id}><Photo pond={pond} v={id} hidden={!known} /><span>{known ? varietyOf(id).name : 'สายพันธุ์ปริศนา'}</span><em>{pct(p)}</em></li>; })}</ul>
            <button className="btn hot" disabled={s.room < 1} onClick={() => { pond.pair(f.id, m.id); setMate(null); }}>{s.room < 1 ? 'บ่อเต็มแล้ว' : `จับคู่กับ${m.name}`}</button></>}
        </>
      )}
      <button className="btn" onClick={() => (sure ? pond.sell(f.id) : setSure(true))}>{sure ? `ยืนยันส่ง${f.name}ไปบ้านใหม่` : `ส่งไปบ้านใหม่ รับ ${f.price} เหรียญ`}</button>
    </section>
  );
}

export function GachaPanel({ s, pond }: { s: Snapshot; pond: Pond }) {
  const poor = s.coins < PRICE && !s.rescue, full = s.room < 1;
  return (
    <>
      <div className="fan">{(['dragon', 'moon', 'opal'] as const).map((v) => <Photo key={v} pond={pond} v={v} />)}</div>
      <button className="btn hot big" disabled={poor || full} onClick={() => pond.pull()}>{full ? 'บ่อเต็มแล้ว' : s.rescue ? 'สุ่มฟรี 1 ตัว' : `สุ่มปลา ${PRICE} เหรียญ`}</button>
      <p className="dim">{poor ? `มี ${s.coins} เหรียญ ยังขาดอีก ${PRICE - s.coins}` : `มี ${s.coins} เหรียญ`} {s.pity + 1 >= PITY ? 'ครั้งหน้าได้หายากมากขึ้นไปแน่นอน' : `อีกไม่เกิน ${PITY - s.pity} ครั้งจะได้หายากมากขึ้นไป`}</p>
      <h3>โอกาสออก</h3>
      <div className="bars rates">{RATES.map((p, i) => <div key={i}><span><Tag r={i as Rarity} /></span><i><b className={`f${i}`} style={{ width: `${(p / RATES[0]) * 100}%` }} /></i><em>{pct(p)}</em></div>)}</div>
      <h3>หาเหรียญได้จาก</h3>
      <p>คนมาชมบ่อทุกเช้า ยิ่งมีปลาหายากที่แข็งแรงยิ่งได้มาก พบสายพันธุ์ใหม่ได้ 50 เหรียญ หรือส่งปลาไปบ้านใหม่ ใช้เหรียญในเกมเท่านั้น ไม่มีการจ่ายเงินจริง</p>
      <h3>เครื่องให้อาหารอัตโนมัติ</h3>
      <p>ให้อาหารทุกวันเวลา 08:00 และ 17:00</p>
      <button className="btn" disabled={s.feeder || s.coins < FEEDER_PRICE} onClick={() => pond.buyFeeder()}>{s.feeder ? 'ติดตั้งแล้ว' : `ซื้อ ${FEEDER_PRICE} เหรียญ`}</button>
    </>
  );
}

export function AlbumPanel({ s, pond }: { s: Snapshot; pond: Pond }) {
  return (
    <>
      <div className="hero"><strong>{s.album.length}/{VARIETIES.length}</strong><span>สายพันธุ์ที่พบ<br />เกิดในบ่อ {s.born} จากไป {s.lost}</span></div>
      {([3, 2, 1, 0] as Rarity[]).map((r) => (
        <section key={r}><h3><Tag r={r} /></h3>
          <ul className="album">{VARIETIES.filter((v) => v.rarity === r).map((v) => { const got = s.album.includes(v.id), n = s.fish.filter((f) => f.variety === v.id && !f.dying && !f.leaving).length; return <li key={v.id} className={got ? 'got' : ''}><Photo pond={pond} v={v.id} hidden={!got} /><b>{got ? v.name : 'ยังไม่พบ'}</b><small>{got ? (n ? `มีอยู่ ${n} ตัว` : 'ไม่มีในบ่อตอนนี้') : 'สุ่มหรือผสมพันธุ์'}</small></li>; })}</ul>
        </section>
      ))}
    </>
  );
}
const Meter = ({ label, value, text, tone = '' }: { label: string; value: number; text: string; tone?: string }) => <div className="meter"><span>{label}</span><i><b className={tone} style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }} /></i><em>{text}</em></div>;

export function WaterPanel({ s, pond }: { s: Snapshot; pond: Pond }) {
  const r = pond.station.model.report, w = s.water, max = Math.max(r.mae, r.seasonal, r.persistence);
  const bars: [string, number, boolean][] = [['โมเดลนี้', r.mae, true], ['เดาว่าเท่าเมื่อวาน', r.seasonal, false], ['เดาว่าเท่าตอนนี้', r.persistence, false]];
  return (
    <>
      <div className="hero"><strong>{w.oxygen.toFixed(1)}</strong><span>mg/L<br />ออกซิเจนในน้ำ</span></div>
      <div className={`advice ${s.advice.level}`} role="status"><b>{{ ok: 'ปกติ', warn: 'เฝ้าระวัง', bad: 'อันตราย' }[s.advice.level]}</b><span>{s.advice.text}</span></div>
      <OxygenChart history={s.history} forecast={s.forecast} />
      <div className="row">
        <button className={s.advice.action ? 'btn hot' : 'btn'} onClick={() => pond.togglePump()}>{s.aerator ? 'ปิดปั๊มลม' : 'เปิดปั๊มลม'}</button>
        <button className="btn" onClick={() => pond.toggleFast()}>{s.fast ? 'เวลาปกติ' : `เร่งเวลา ${FAST} เท่า`}</button>
      </div>
      <dl className="stats"><div><dt>อุณหภูมิ</dt><dd>{w.temp.toFixed(1)} °C</dd></div><div><dt>pH</dt><dd>{w.ph.toFixed(1)}</dd></div><div><dt>แอมโมเนีย</dt><dd>{w.ammonia.toFixed(2)} mg/L</dd></div></dl>
      <h3>พยากรณ์คลาดเคลื่อนเฉลี่ย {r.mae.toFixed(2)} mg/L</h3>
      <div className="bars">{bars.map(([n, v, me]) => <div key={n} className={me ? 'me' : ''}><span>{n}</span><i><b style={{ width: `${(v / max) * 100}%` }} /></i><em>{v.toFixed(2)}</em></div>)}</div>
      <p className="dim">วัดกับ {r.test} ชั่วโมงสุดท้ายที่โมเดลไม่เคยเห็น เฉลี่ยช่วง 1 ถึง 12 ชั่วโมงข้างหน้า แถบสีจางในกราฟครอบคลุมค่าจริง {Math.round(r.coverage * 100)}% ของเวลา</p>
      <details><summary>ดูเป็นตาราง</summary><table><thead><tr><th>เวลา</th><th>พยากรณ์</th><th>ช่วง</th></tr></thead><tbody>{s.forecast.map((p) => <tr key={p.hour}><td>{hhmm(p.hour)}</td><td>{p.value.toFixed(1)}</td><td>{p.lo.toFixed(1)}-{p.hi.toFixed(1)}</td></tr>)}</tbody></table></details>
      <p className="dim">ข้อมูลน้ำทั้งหมดมาจากแบบจำลอง ไม่ใช่เซ็นเซอร์จริง</p>
    </>
  );
}

export function AboutPanel({ pond }: { pond: Pond }) {
  const m = aiMetrics, r = pond.station.model.report, [sure, setSure] = useState(false);
  return (
    <>
      <p>บ่อนี้ไม่มีรูปภาพหรือวิดีโอเลย ทุกอย่างคำนวณสดบนเครื่องของคุณ และทุกส่วนทำงานต่อกันจริง ให้อาหารมาก น้ำก็เสียเร็ว ออกซิเจนต่ำ ปลาก็เฉื่อยและป่วย</p>
      <h3>ระบบเกม</h3>
      <p>ลูกปลาสืบทอดสายพันธุ์ ขนาด อายุขัย และนิสัยจากพ่อแม่ มีสูตรผสมลับและการกลายพันธุ์ โอกาสสุ่มที่แสดงคือค่าเดียวกับที่โค้ดใช้ และมีเทสต์ตรวจว่าตรงกันจริง</p>
      <h3>Web และ Mobile</h3>
      <p>React และ TypeScript ใช้ได้ทั้งเมาส์และนิ้ว จัดหน้าจอใหม่เองเมื่อหมุนโทรศัพท์ และลดความละเอียดภาพให้เองถ้าเครื่องช้า</p>
      <h3>กราฟิก</h3>
      <p>วาดด้วย WebGL2 โดยตรง คลื่นน้ำแก้สมการคลื่นบนกริด แล้วใช้คลื่นชุดเดียวกันหักเหภาพและรวมแสงลงพื้นบ่อ ปลามีกระดูกสันหลัง 14 ข้อ และตัดสินใจว่ายด้วยกฎฝูงปลา</p>
      <h3>AI</h3>
      <p>เส้นที่วาดถูกย่อเป็นภาพ 20 x 20 แล้วส่งเข้าโครงข่ายประสาทขนาดเล็กที่เทรนมาเพื่อเกมนี้ ไม่ใช้ไลบรารี ML แม่น {(m.accuracy * 100).toFixed(1)}% จากชุดทดสอบ {m.testSize.toLocaleString()} รูป</p>
      <div className="scroll"><table className="conf"><caption>แถวคือรูปจริง คอลัมน์คือสิ่งที่โมเดลตอบ</caption><thead><tr><th />{CLASSES.map((c) => <th key={c}>{LABEL[c]}</th>)}</tr></thead>
        <tbody>{m.confusion.map((row, i) => <tr key={i}><th>{LABEL[CLASSES[i]]}</th>{row.map((n, j) => <td key={j} className={i === j ? 'hit' : n ? 'miss' : ''}>{n}</td>)}</tr>)}</tbody></table></div>
      <h3>Data Science</h3>
      <p>จำลองคุณภาพน้ำ {r.rows.toLocaleString()} ชั่วโมง แล้วเทรน ridge regression พยากรณ์ออกซิเจนล่วงหน้า 12 ชั่วโมง แบ่งข้อมูลตามเวลาและเทียบกับวิธีเดาง่ายๆ สองแบบ</p>
      <h3>ข้อจำกัด</h3>
      <p>ทั้งลายเส้นที่ใช้เทรนและข้อมูลน้ำเป็นข้อมูลที่สร้างขึ้น ตัวเลขความแม่นจึงยังไม่ได้ยืนยันกับลายมือคนจริงหรือบ่อจริง ส่วนปลาระดับตำนานเป็นปลาในจินตนาการ</p>
      <h3>บันทึกเกม</h3>
      <p>เกมบันทึกเองในเบราว์เซอร์เครื่องนี้ ปิดหน้าแล้วเวลาในบ่อจะหยุดรอ ปลาไม่ตายตอนคุณไม่อยู่</p>
      <button className="btn" onClick={() => { if (sure) pond.restart(); setSure(!sure); }}>{sure ? 'ยืนยัน ลบปลาและสมุดทั้งหมด' : 'เริ่มเกมใหม่'}</button>
    </>
  );
}
