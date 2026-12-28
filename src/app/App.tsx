import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CLASSES, LABEL, SHAPES, shapePath, type ShapeName } from '../ai/shapes.ts';
import { GRID, type Prediction } from '../ai/gesture.ts';
import { Pond, type Snapshot } from './controller.ts';
import { varietyOf } from '../content/varieties.ts';
import { AboutPanel, AlbumPanel, FishPanel, GachaPanel, Photo, Tag, WaterPanel } from '../components/Panels.tsx';
import { PRICE } from '../game/gacha.ts';
import { Icon } from '../components/icons.tsx';

type Panel = 'fish' | 'gacha' | 'album' | 'water' | 'about';
const TITLES: Record<Panel, string> = { fish: 'ฝูงปลา', gacha: 'สุ่มปลา', album: 'สมุดสะสม', water: 'คุณภาพน้ำ', about: 'เบื้องหลัง' };

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null), [pond, setPond] = useState<Pond | null>(null), [error, setError] = useState(false);
  useEffect(() => {
    let p: Pond | null = null;
    try { p = new Pond(canvas.current!); setPond(p); } catch (e) { console.error(e); setError(true); }
    return () => p?.destroy();
  }, []);
  return (
    <main>
      <canvas ref={canvas} aria-label="บ่อปลาคาร์ปมองจากด้านบน แตะเพื่อให้อาหาร" />
      {error && <div className="fail"><h1>มัจฉา</h1><p>เบราว์เซอร์นี้เปิด WebGL2 ไม่ได้ จึงวาดบ่อปลาไม่ได้ ลองเปิดด้วย Chrome, Edge, Firefox หรือ Safari รุ่นใหม่ และเปิดการเร่งกราฟิกด้วยฮาร์ดแวร์ในการตั้งค่า</p></div>}
      {pond && <Hud pond={pond} />}
    </main>
  );
}

function Hud({ pond }: { pond: Pond }) {
  const s = useSyncExternalStore(pond.subscribe, pond.snapshot), [panel, setPanel] = useState<Panel | null>(null), seen = useRef<number | null>(null);
  // แตะปลาในบ่อแล้วเปิดประวัติให้
  useEffect(() => { if (s.selected !== null && s.selected !== seen.current) setPanel('fish'); seen.current = s.selected; }, [s.selected]);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(null); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  const toggle = (p: Panel) => setPanel((q) => (q === p ? null : p));
  const h = ((s.water.hour % 24) + 24) % 24, time = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  const night = h >= 18.5 || h < 6, part = night ? 'กลางคืน' : h < 11 ? 'เช้า' : h < 16 ? 'กลางวัน' : 'เย็น', hungry = s.fish.filter((f) => f.hunger > 0.85 && !f.dying && !f.leaving).length;
  const [note, setNote] = useState<string | null>(null), noteId = s.toast?.id;
  useEffect(() => { if (!s.toast) return; setNote(s.toast.text); const t = setTimeout(() => setNote(null), 6000); return () => clearTimeout(t); }, [noteId]);
  const hint = s.mode === 'feed' && hungry ? `ปลาหิวมาก ${hungry} ตัว แตะน้ำเพื่อให้อาหาร` : s.mode === 'feed' ? 'แตะน้ำเพื่อให้อาหาร แตะปลาเพื่อทำความรู้จัก' : 'ลากเส้นเดียวเป็นรูปบนผิวน้ำ แล้วรอดูฝูงปลา';
  return (
    <div className={panel ? 'hud open' : 'hud'}>
      <header>
        <h1>มัจฉา</h1>
        <button className={`status ${s.advice.level}`} onClick={() => toggle('water')} aria-label={`วันที่ ${s.day} ${part} ${time} ออกซิเจน ${s.water.oxygen.toFixed(1)} เปิดข้อมูลน้ำ`}><Icon name={night ? 'moon' : h >= 16 ? 'dusk' : 'sun'} /><span>วันที่ {s.day} {part}<small>{time} น.</small></span><i /><span>O₂ {s.water.oxygen.toFixed(1)}</span></button>
        <button className="status purse" onClick={() => toggle('gacha')} aria-label={`มี ${s.coins} เหรียญ เปิดหน้าสุ่มปลา`}><Icon name="coin" /><span>{s.coins}</span></button>
      </header>
      <nav className="env" aria-label="บรรยากาศ">
        <Tool icon="sun" label="ไปตอนเช้า" on={h >= 6 && h < 16} onClick={() => pond.skipTo(9)} />
        <Tool icon="dusk" label="ไปตอนเย็น" on={h >= 16 && h < 18.7} onClick={() => pond.skipTo(17.4)} />
        <Tool icon="moon" label="ไปตอนกลางคืน" on={h >= 18.7 || h < 6} onClick={() => pond.skipTo(21)} />
        <hr />
        <Tool icon="rain" label="ฝนตก" on={s.rain} toggle onClick={() => pond.toggleRain()} />
        <Tool icon={s.sound ? 'soundOn' : 'soundOff'} label="เสียงน้ำ" on={s.sound} toggle onClick={() => pond.toggleSound()} />
        <Tool icon={s.paused ? 'play' : 'pause'} label={s.paused ? 'เล่นต่อ' : 'หยุดภาพ'} on={false} onClick={() => pond.togglePause()} />
        <Tool icon="about" label="เบื้องหลัง" on={panel === 'about'} onClick={() => toggle('about')} />
      </nav>
      {panel && (
        <aside aria-label={TITLES[panel]}>
          <div className="head"><h2>{TITLES[panel]}</h2><button className="x" aria-label="ปิด" onClick={() => setPanel(null)}><Icon name="close" /></button></div>
          <div className="body" key={panel}>{panel === 'fish' ? <FishPanel s={s} pond={pond} /> : panel === 'gacha' ? <GachaPanel s={s} pond={pond} /> : panel === 'album' ? <AlbumPanel s={s} pond={pond} /> : panel === 'water' ? <WaterPanel s={s} pond={pond} /> : <AboutPanel pond={pond} />}</div>
        </aside>
      )}
      {s.reveal && <RevealCard s={s} pond={pond} />}
      <footer>
        {note && <p className="toast" role="status">{note}</p>}
        {s.mode === 'draw' && <DrawCard s={s} pond={pond} />}
        {!(s.mode === 'draw' && s.prediction) && <p className="hint">{hint}</p>}
        <nav className="dock" aria-label="เครื่องมือ">
          <Dock icon="feed" label="ให้อาหาร" on={s.mode === 'feed'} onClick={() => (s.mode === 'feed' ? pond.feedCenter() : pond.setMode('feed'))} />
          <Dock icon="draw" label="วาดรูป" on={s.mode === 'draw'} onClick={() => { pond.setMode('draw'); setPanel(null); }} />
          <hr />
          <Dock icon="fish" label="ฝูงปลา" on={panel === 'fish'} onClick={() => toggle('fish')} />
          <Dock icon="egg" label="สุ่มปลา" on={panel === 'gacha'} onClick={() => toggle('gacha')} />
          <Dock icon="book" label="สะสม" on={panel === 'album'} onClick={() => toggle('album')} />
          <Dock icon="water" label="น้ำ" on={panel === 'water'} onClick={() => toggle('water')} />
        </nav>
      </footer>
    </div>
  );
}

function RevealCard({ s, pond }: { s: Snapshot; pond: Pond }) {
  const r = s.reveal!, v = varietyOf(r.variety), ok = useRef<HTMLButtonElement>(null), again = s.coins >= PRICE && s.room > 0;
  useEffect(() => { ok.current?.focus(); const f = (e: KeyboardEvent) => { if (e.key === 'Escape') pond.closeReveal(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [r.id]);
  return (
    <div className="veil" onClick={(e) => { if (e.target === e.currentTarget) pond.closeReveal(); }}>
      <div className={`reveal r${v.rarity}`} role="dialog" aria-modal="true" aria-label={`ได้${v.name}`} key={r.id}>
        <div className="stage"><Photo pond={pond} v={r.variety} seed={r.seed} /></div>
        <Tag r={v.rarity} />
        <h2>{v.name}</h2>
        <p>{r.fresh ? 'สายพันธุ์ใหม่เข้าสมุดแล้ว รับ 50 เหรียญ ' : ''}{r.sex === 'f' ? 'ตัวเมีย' : 'ตัวผู้'} ชื่อ{r.name} กำลังว่ายเข้าบ่อ</p>
        <div className="row"><button ref={ok} className="btn" onClick={() => pond.closeReveal()}>ไปดูในบ่อ</button><button className="btn hot" disabled={!again} onClick={() => pond.pull()}>สุ่มอีก {PRICE}</button></div>
      </div>
    </div>
  );
}

interface B { icon: string; label: string; on: boolean; toggle?: boolean; onClick: () => void }
const Tool = ({ icon, label, on, toggle, onClick }: B) => <button className={on ? 'on' : ''} title={label} aria-label={label} aria-pressed={toggle ? on : undefined} onClick={onClick}><Icon name={icon} /></button>;
const Dock = ({ icon, label, on, onClick }: B) => <button className={on ? 'on' : ''} aria-pressed={on} onClick={onClick}><Icon name={icon} /><span>{label}</span></button>;

const glyph = Object.fromEntries(SHAPES.map((n) => [n, `${shapePath(n, 60).map((p, i) => `${i ? 'L' : 'M'}${(p.x * 8.500 + 12).toFixed(1)} ${(p.y * 8.500 + 12).toFixed(1)}`).join('')}Z`])) as Record<ShapeName, string>;

function DrawCard({ s, pond }: { s: Snapshot; pond: Pond }) {
  const p = s.prediction;
  return (
    <div className="draw">
      {p && <Result p={p} forming={!!s.forming} />}
      <div className="shapes" role="group" aria-label="หรือเลือกรูปให้ปลาว่าย">
        {SHAPES.map((n) => <button key={n} title={LABEL[n]} aria-label={`ให้ปลาว่ายเป็น${LABEL[n]}`} className={s.forming === n ? 'on' : ''} onClick={() => pond.form(n)}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinejoin="round" aria-hidden="true"><path d={glyph[n]} /></svg></button>)}
        {s.forming && <button className="txt" onClick={() => pond.scatter()}>แยกย้าย</button>}
      </div>
    </div>
  );
}

function Result({ p, forming }: { p: Prediction; forming: boolean }) {
  const top = [...p.probs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3), sure = p.name !== 'other' && p.prob >= 0.6;
  return (
    <div className="result" role="status">
      <svg viewBox={`0 0 ${GRID} ${GRID}`} width="72" height="72" shapeRendering="crispEdges" aria-label="ภาพที่ AI เห็น">{[...p.image].map((v, i) => v > 0.05 && <rect key={i} x={i % GRID} y={Math.floor(i / GRID)} width="1" height="1" opacity={v} />)}</svg>
      <div>
        <b>{sure ? `AI เห็นเป็น${LABEL[p.name]}` : 'AI ยังไม่แน่ใจว่าเป็นรูปอะไร'}</b>
        {top.map(([i, v]) => <div className="prob" key={i}><span>{LABEL[CLASSES[i]]}</span><i><u style={{ width: `${v * 100}%` }} /></i><em>{Math.round(v * 100)}%</em></div>)}
        {!sure && !forming && <small>ลองวงกลม หัวใจ ดาว อินฟินิตี้ หรือสามเหลี่ยม</small>}
      </div>
    </div>
  );
}
