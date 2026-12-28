/** เสียงน้ำสังเคราะห์สดด้วย Web Audio ไม่มีไฟล์เสียง */
export class Ambience {
  on = false;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private rainGain!: GainNode;
  private timer = 0;

  toggle() {
    this.on = !this.on;
    if (this.on && !this.ctx) { try { this.build(); } catch { this.on = false; return; } }
    if (!this.ctx) return;
    void this.ctx.resume();
    this.master.gain.setTargetAtTime(this.on ? 0.5 : 0, this.ctx.currentTime, 0.4);
  }
  private build() {
    const c = (this.ctx = new AudioContext()), buf = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = buf.getChannelData(0);
    let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 4; }
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    const layer = (type: BiquadFilterType, f: number, q: number, g: number) => {
      const s = c.createBufferSource(), fl = c.createBiquadFilter(), gn = c.createGain();
      s.buffer = buf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; gn.gain.value = g; s.connect(fl).connect(gn).connect(this.master); s.start(0, Math.random() * 3); return gn;
    };
    layer('lowpass', 420, 0.4, 0.35); layer('bandpass', 1100, 1.2, 0.3);
    this.rainGain = layer('highpass', 1800, 0.3, 0);
    this.timer = window.setInterval(() => { if (this.on && Math.random() < 0.55) this.blip(500 + Math.random() * 700, 0.05); }, 420);
  }
  private blip(f: number, g: number) {
    const c = this.ctx!; if (c.state !== 'running') return;
    const o = c.createOscillator(), n = c.createGain(), t = c.currentTime;
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.09);
    n.gain.setValueAtTime(0, t); n.gain.linearRampToValueAtTime(g, t + 0.008); n.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(n).connect(this.master); o.start(t); o.stop(t + 0.2);
  }
  plop() { if (this.on && this.ctx) this.blip(320, 0.22); }
  rain(on: boolean) { if (this.ctx) this.rainGain.gain.setTargetAtTime(on ? 1.6 : 0, this.ctx.currentTime, 0.8); }
  stop() { clearInterval(this.timer); void this.ctx?.close(); this.ctx = null; }
}
