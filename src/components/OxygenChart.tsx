import { useEffect, useRef, useState } from 'react';
import type { Point } from '../water/forecast.ts';
import { LOW_OXYGEN, type Reading } from '../water/water.ts';

const clock = (h: number) => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;
const PAST = 24, H = 190, M = { l: 26, r: 10, t: 22, b: 24 };

export function OxygenChart({ history, forecast }: { history: Reading[]; forecast: Point[] }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(320), [hover, setHover] = useState<number | null>(null);
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(Math.max(220, e.contentRect.width))); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  const past = history.slice(-PAST - 1), now = past[past.length - 1], start = past[0].hour, end = forecast[forecast.length - 1].hour;
  const top = Math.max(9, Math.ceil(Math.max(...past.map((p) => p.oxygen), ...forecast.map((p) => p.hi))));
  const x = (h: number) => M.l + ((h - start) / (end - start)) * (w - M.l - M.r), y = (v: number) => H - M.b - (Math.min(v, top) / top) * (H - M.t - M.b);
  const path = (p: [number, number][]) => p.map(([a, b], i) => `${i ? 'L' : 'M'}${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join('');
  const fc: [number, number][] = [[now.hour, now.oxygen], ...forecast.map((p): [number, number] => [p.hour, p.value])];
  const band = path([[now.hour, now.oxygen], ...forecast.map((p): [number, number] => [p.hour, p.hi]), ...[...forecast].reverse().map((p): [number, number] => [p.hour, p.lo])]) + 'Z';
  const all = [...past.map((p) => ({ hour: p.hour, v: p.oxygen, f: null as Point | null })), ...forecast.map((p) => ({ hour: p.hour, v: p.value, f: p as Point | null }))];
  const sel = hover === null ? null : all.find((p) => p.hour === hover) ?? null;
  const ticks = all.filter((p) => ((p.hour % 24) + 24) % 6 === 0);
  const move = (cx: number) => { const r = box.current!.getBoundingClientRect(), h = Math.round(start + ((cx - r.left - M.l) / (w - M.l - M.r)) * (end - start)); setHover(Math.min(end, Math.max(start, h))); };
  return (
    <div className="chart" ref={box}>
      <svg width={w} height={H} role="img" tabIndex={0} aria-label={`ออกซิเจนในน้ำ ตอนนี้ ${now.oxygen.toFixed(1)} mg/L พยากรณ์ 12 ชั่วโมงข้างหน้าต่ำสุด ${Math.min(...forecast.map((p) => p.value)).toFixed(1)}`}
        onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
        onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); setHover((h) => Math.min(end, Math.max(start, (h ?? now.hour) + d))); } }}>
        {[0, 3, 6, 9].filter((v) => v <= top).map((v) => <g key={v}><line x1={M.l} x2={w - M.r} y1={y(v)} y2={y(v)} className="grid" /><text x={M.l - 7} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
        {ticks.map((p) => <text key={p.hour} x={x(p.hour) > w - 26 ? w : x(p.hour)} y={H - 6} textAnchor={x(p.hour) > w - 26 ? 'end' : 'middle'}>{clock(p.hour)}</text>)}
        <path d={band} className="band" />
        <line x1={M.l} x2={w - M.r} y1={y(LOW_OXYGEN)} y2={y(LOW_OXYGEN)} className="limit" />
        <line x1={x(now.hour)} x2={x(now.hour)} y1={M.t - 4} y2={H - M.b} className="now" />
        <text x={x(now.hour) - 6} y={12} textAnchor="end">วัดได้</text><text x={x(now.hour) + 6} y={12}>พยากรณ์</text>
        <text x={M.l + 4} y={y(LOW_OXYGEN) + 14}>เกณฑ์ {LOW_OXYGEN}</text>
        <path d={path(past.map((p) => [p.hour, p.oxygen]))} className="line" /><path d={path(fc)} className="line dash" />
        {sel ? <><line x1={x(sel.hour)} x2={x(sel.hour)} y1={M.t} y2={H - M.b} className="cross" /><circle cx={x(sel.hour)} cy={y(sel.v)} r="5" className="dot" /></> : <circle cx={x(now.hour)} cy={y(now.oxygen)} r="4.500" className="dot" />}
      </svg>
      {sel && <div className="tip" style={{ left: Math.min(w - 134, Math.max(0, x(sel.hour) - 67)) }}><b>{sel.v.toFixed(1)} mg/L</b><span>{clock(sel.hour)} น.{sel.f ? ` (${sel.f.lo.toFixed(1)}-${sel.f.hi.toFixed(1)})` : ''}</span></div>}
    </div>
  );
}
