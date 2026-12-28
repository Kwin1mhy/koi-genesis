import * as S from './shaders.ts';
import { buildFish, MAX_VERTS, STRIDE } from './fishMesh.ts';
import { varietyOf, type VarietyId } from '../content/varieties.ts';
import { skyAt } from './sky.ts';
import { JOINTS, type Fish, type World } from '../simulation/world.ts';

const PW = 400, PH = 160;
type U = Record<string, WebGLUniformLocation | null>;
interface Prog { p: WebGLProgram; u: U }
interface Target { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }
export interface FrameState { hour: number; murk: number; selected: number | null; stroke: { x: number; y: number }[] }

interface Look { variety: VarietyId; seed: number }

export class Renderer {
  private blank!: Target;
  private photo!: Target;
  private photos = new Map<string, string>();
  private gl: WebGL2RenderingContext;
  private prog: Record<string, Prog> = {};
  private noise!: Target; private floor!: Target; private scene!: Target; private shadow!: Target; private caus!: Target;
  private rip: [Target, Target] = [] as never;
  private fishBuf!: WebGLBuffer; private fishVAO!: WebGLVertexArrayObject; private sprBuf!: WebGLBuffer; private sprVAO!: WebGLVertexArrayObject; private empty!: WebGLVertexArrayObject;
  private verts = new Float32Array(MAX_VERTS * STRIDE);
  private spr = new Float32Array(900 * 7);
  private acc = 0;
  private float = true;
  private sized = '';
  private opened = 1;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    this.float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    const q = S.quadVS;
    const src: Record<string, [string, string]> = {
      noise: [q, S.noiseFS], floor: [q, S.floorFS], ripple: [q, S.rippleFS], caustic: [q, S.causticFS], bed: [q, S.bedFS],
      fish: [S.fishVS, S.fishFS], fishShadow: [S.fishVS, S.fishShadowFS], surface: [q, S.surfaceFS], pad: [S.objVS, S.padFS], flower: [S.objVS, S.flowerFS], sprite: [S.spriteVS, S.spriteFS],
    };
    for (const k in src) this.prog[k] = this.compile(k, ...src[k]);
    this.empty = gl.createVertexArray()!;
    this.fishVAO = gl.createVertexArray()!; this.fishBuf = gl.createBuffer()!;
    gl.bindVertexArray(this.fishVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.fishBuf); gl.bufferData(gl.ARRAY_BUFFER, this.verts.byteLength, gl.DYNAMIC_DRAW);
    [[2, 0], [3, 2], [2, 5], [2, 7]].forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, off * 4); });
    this.sprVAO = gl.createVertexArray()!; this.sprBuf = gl.createBuffer()!;
    gl.bindVertexArray(this.sprVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.sprBuf); gl.bufferData(gl.ARRAY_BUFFER, this.spr.byteLength, gl.DYNAMIC_DRAW);
    [[4, 0], [3, 4]].forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 28, off * 4); gl.vertexAttribDivisor(i, 1); });
    this.blank = this.target(1, 1); this.photo = this.target(PW, PH);
    this.noise = this.target(512, 512, this.float, true);
    this.full('noise', this.noise, () => {});
    gl.bindTexture(gl.TEXTURE_2D, this.noise.tex); gl.generateMipmap(gl.TEXTURE_2D);
  }

  private compile(name: string, vs: string, fs: string): Prog {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(t)!; gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(p, sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getShaderInfoLog(sh)}`);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getProgramInfoLog(p)}`);
    const u: U = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i)!.name; u[nm.replace('[0]', '')] = gl.getUniformLocation(p, nm); }
    return { p, u };
  }

  private target(w: number, h: number, float = false, repeat = false): Target {
    const gl = this.gl, tex = gl.createTexture()!, fb = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wr = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { fb, tex, w, h };
  }
  private drop(t?: Target) { if (t) { this.gl.deleteTexture(t.tex); this.gl.deleteFramebuffer(t.fb); } }

  private use(name: string, to: Target | null): U {
    const gl = this.gl, g = this.prog[name];
    gl.useProgram(g.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null);
    gl.viewport(0, 0, to?.w ?? this.canvas.width, to?.h ?? this.canvas.height);
    return g.u;
  }
  private tex(u: U, name: string, unit: number, t: Target) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.uniform1i(u[name] ?? null, unit); }
  private full(name: string, to: Target | null, set: (u: U) => void) {
    const gl = this.gl, u = this.use(name, to); gl.disable(gl.BLEND); gl.bindVertexArray(this.empty); set(u); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private resize(world: World) {
    const { width: w, height: h } = this.canvas, key = `${w}x${h}`;
    if (key === this.sized) return;
    this.sized = key;
    for (const t of [this.floor, this.scene, this.shadow, this.caus, ...this.rip]) this.drop(t);
    this.scene = this.target(w, h); this.floor = this.target(w, h);
    const s = Math.min(1, 640 / Math.max(w, h));
    this.shadow = this.target(Math.round(w * s), Math.round(h * s));
    this.caus = this.target(Math.round(world.w * 48), Math.round(world.h * 48));
    const rw = Math.round(world.w * 27), rh = Math.round(world.h * 27);
    this.rip = [this.target(rw, rh, this.float), this.target(rw, rh, this.float)];
    this.full('floor', this.floor, (u) => { this.gl.uniform2f(u.uWorld, world.w, world.h); this.tex(u, 'uNoise', 0, this.noise); });
  }

  private ripples(world: World, dt: number) {
    const gl = this.gl;
    if (!this.float) { world.drops.length = 0; return; }
    this.acc = Math.min(this.acc + dt, 3 / 60);
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60;
      const d = world.drops.splice(0, 24), arr = new Float32Array(96);
      d.forEach((q, i) => arr.set([q.x, q.y, q.r, q.s], i * 4));
      this.full('ripple', this.rip[1], (u) => {
        this.tex(u, 'uH', 0, this.rip[0]); gl.uniform2f(u.uPx, 1 / this.rip[0].w, 1 / this.rip[0].h); gl.uniform2f(u.uWorld, world.w, world.h);
        gl.uniform4fv(u.uDrops, arr); gl.uniform1i(u.uN, d.length);
      });
      this.rip.reverse();
    }
    if (world.drops.length > 200) world.drops.length = 200;
  }

  render(world: World, dt: number, st: FrameState) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    this.resize(world);
    this.ripples(world, dt);
    const t = world.time, W = world.w, H = world.h, sky = skyAt(st.hour, world.rain);
    const light = (u: U) => { gl.uniform3fv(u.uSun, sky.sun); gl.uniform3fv(u.uAmb, sky.amb); gl.uniform3fv(u.uWater, sky.water); gl.uniform1f(u.uNight, sky.night); gl.uniform2f(u.uWorld, W, H); };
    const px = (u: U) => gl.uniform2f(u.uPx, 1 / this.rip[0].w, 1 / this.rip[0].h);
    this.opened += ((sky.night > 0.5 ? 0.25 : 1) - this.opened) * Math.min(1, dt * 0.8);

    this.full('caustic', this.caus, (u) => { gl.uniform2f(u.uWorld, W, H); px(u); gl.uniform1f(u.uT, t); this.tex(u, 'uNoise', 0, this.noise); this.tex(u, 'uH', 1, this.rip[0]); });

    // เตรียมผิวปลาครั้งเดียว ใช้ทั้งเงาและตัวจริง
    const order = [...world.fishes].sort((a, b) => b.depth - a.depth);
    let u = this.use('fishShadow', this.shadow);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform2f(u.uWorld, W, H);
    gl.bindVertexArray(this.fishVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.fishBuf);
    const drawFish = (f: (typeof order)[number]) => { const n = buildFish(f, this.verts, t); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.verts, 0, n * STRIDE); gl.drawArrays(gl.TRIANGLES, 0, n); };
    for (const f of order) { const k = 1 - f.depth; gl.uniform2f(u.uOff, 0.12 + 0.3 * k, -0.14 - 0.34 * k); gl.uniform1f(u.uK, 0.95 - 0.35 * k); drawFish(f); }
    gl.bindVertexArray(this.empty);
    this.plants(world, this.shadow, 1, light, 0.3, -0.36);
    gl.blendEquation(gl.FUNC_ADD);

    const murk = st.murk;
    this.full('bed', this.scene, (v) => {
      light(v); this.tex(v, 'uFloor', 0, this.floor); this.tex(v, 'uCaus', 1, this.caus); this.tex(v, 'uShadow', 2, this.shadow); this.tex(v, 'uNoise', 3, this.noise);
      gl.uniform1f(v.uCausK, sky.caus); gl.uniform1f(v.uMurk, murk);
    });

    u = this.use('fish', this.scene); light(u);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.fishVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.fishBuf);
    this.tex(u, 'uNoise', 0, this.noise); this.tex(u, 'uCaus', 1, this.caus); this.tex(u, 'uShadow', 2, this.shadow);
    gl.uniform1f(u.uCausK, sky.caus); gl.uniform1f(u.uMurk, murk); gl.uniform2f(u.uOff, 0, 0);
    for (const f of order) {
      this.skin(u, f, t); gl.uniform1f(u.uDepth, f.depth); gl.uniform1f(u.uFade, 1 - Math.max(0, f.dying - 0.55) / 0.45); gl.uniform1f(u.uPale, Math.max(Math.min(1, f.dying * 3) * 0.7, (1 - f.health / 100) * 0.35)); gl.uniform1f(u.uPick, st.selected === f.id ? 1 : 0);
      drawFish(f);
    }

    this.full('surface', null, (v) => {
      light(v); px(v); this.tex(v, 'uScene', 0, this.scene); this.tex(v, 'uH', 1, this.rip[0]); this.tex(v, 'uNoise', 2, this.noise);
      gl.uniform3fv(v.uSkyA, sky.skyA); gl.uniform3fv(v.uSkyB, sky.skyB); gl.uniform1f(v.uT, t); gl.uniform1f(v.uRain, world.rain);
    });

    // ของลอยบนผิวน้ำ
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let n = 0;
    const add = (x: number, y: number, r: number, rot: number, kind: number, a: number, b: number) => { if (n < 900) this.spr.set([x, y, r, rot, kind, a, b], 7 * n++); };
    if (world.aerator) { const a = world.aeratorPos(); for (let i = 0; i < 26; i++) { const c = t * 0.6 + i * 0.137, s = c % 1, an = Math.sin(i * 12.9 + Math.floor(c) * 78.2) * 40; add(a.x + Math.cos(an) * (0.05 + ((i * 0.618) % 1) * 0.42 + s * 0.12), a.y + Math.sin(an) * (0.05 + ((i * 0.618) % 1) * 0.42 + s * 0.12), 0.045 + 0.05 * ((i * 0.37) % 1), 0, 5, 0, Math.sin(s * Math.PI)); } }
    for (const q of world.petals) add(q.x, q.y, q.size, q.rot, 0, q.tint, 1);
    for (const e of world.eggs) for (let i = 0; i < 16; i++) { const a = i * 2.4, r = Math.sqrt(i + 0.4) * 0.085; add(e.x + Math.cos(a) * r + Math.sin(t * 0.9 + i) * 0.008, e.y + Math.sin(a) * r, 0.085, 0, 7, 0.35 + 0.65 * ((i * 0.37) % 1), 1); }
    for (const q of world.pellets) add(q.x, q.y, 0.07, 0, 1, 0, Math.min(1, (45 - q.age) / 3));
    if (sky.night > 0.35) for (const l of world.lanterns) add(l.x, l.y, 2.5, 0, 3, 0, (sky.night - 0.35) * 1.5 * (0.5 + 0.05 * Math.sin(t * 7 + l.seed)));
    if (world.court) for (let i = 0; i < 5; i++) { const s = (t * 0.35 + i / 5) % 1; add(world.court.x + Math.sin(i * 4 + t * 0.6) * 0.5, world.court.y - 0.2 + s * 1.5, 0.13 + 0.07 * Math.sin(i * 7), Math.sin(t + i) * 0.25, 6, 0, Math.sin(s * Math.PI) * 0.9); }
    this.sprites(n, light); n = 0;
    this.plants(world, null, 0, light, 0, 0);
    if (sky.night > 0.35) {
      const v = this.use('flower', null); light(v); gl.bindVertexArray(this.empty); this.tex(v, 'uNoise', 0, this.noise);
      gl.uniform1i(v.uKind, 1); gl.uniform1i(v.uMode, 0); gl.uniform1f(v.uT, t); gl.uniform1f(v.uOpen, 1);
      for (const l of world.lanterns) { gl.uniform4f(v.uObj, l.x, l.y, 0.5 * Math.min(1, (sky.night - 0.35) * 2.4), l.rot); gl.uniform1f(v.uSeed, l.seed); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      for (let i = 0; i < 22; i++) {
        const a = i * 1.7, x = W * (0.5 + 0.52 * Math.sin(t * 0.045 + a * 3.1)), y = H * (0.5 + 0.52 * Math.cos(t * 0.037 + a * 2.3));
        add(x, y, 0.2, 0, 2, 0, sky.night * Math.max(0, Math.sin(t * 0.8 + a * 5)));
      }
    }
    st.stroke.forEach((q, i) => add(q.x, q.y, 0.13, 0, 4, 0, 0.35 + 0.65 * (i / st.stroke.length)));
    this.sprites(n, light);
  }

  private skin(u: U, f: Look, t: number) {
    const gl = this.gl, v = varietyOf(f.variety);
    gl.uniform3fv(u.uBase, v.base); gl.uniform3fv(u.uHi, v.hi); gl.uniform3fv(u.uSumi, v.sumi); gl.uniform4fv(u.uPat, v.pattern); gl.uniform1i(u.uType, v.type);
    gl.uniform4fv(u.uGlow, v.glow ?? [0, 0, 0, 0]); gl.uniform1f(u.uIris, v.iris ?? 0); gl.uniform1f(u.uSeed, f.seed); gl.uniform1f(u.uTime, t);
  }

  /** ถ่ายรูปปลาตัวจริงด้วยเชดเดอร์ชุดเดียวกับในบ่อ ใช้ในรายชื่อและสมุดสะสม */
  portrait(look: Look): string {
    const key = `${look.variety}:${look.seed.toFixed(3)}`, hit = this.photos.get(key);
    if (hit) return hit;
    const gl = this.gl, W = 2.5, H = 1, len = 2.02, spine = new Float32Array(JOINTS * 2);
    if (gl.isContextLost()) return '';
    for (let i = 0; i < JOINTS; i++) { spine[i * 2] = 2.28 - (len * 0.94 * i) / (JOINTS - 1); spine[i * 2 + 1] = 0.5; }
    const n = buildFish({ len, spine, amp: 0.045, phase: 1.2, speed: 0.6, seed: 1, turn: 0 } as unknown as Fish, this.verts, 0);
    const u = this.use('fish', this.photo);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform3f(u.uSun, 1.12, 1.04, 0.92); gl.uniform3f(u.uAmb, 0.82, 0.86, 0.88); gl.uniform3f(u.uWater, 0.05, 0.2, 0.17); gl.uniform1f(u.uNight, 0.45); gl.uniform2f(u.uWorld, W, H); gl.uniform2f(u.uOff, 0, 0);
    gl.uniform1f(u.uCausK, 0); gl.uniform1f(u.uMurk, 0); gl.uniform1f(u.uDepth, 0); gl.uniform1f(u.uPick, 0); gl.uniform1f(u.uFade, 1); gl.uniform1f(u.uPale, 0);
    this.tex(u, 'uNoise', 0, this.noise); this.tex(u, 'uCaus', 1, this.blank); this.tex(u, 'uShadow', 2, this.blank); this.skin(u, look, 1);
    gl.bindVertexArray(this.fishVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.fishBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.verts, 0, n * STRIDE); gl.drawArrays(gl.TRIANGLES, 0, n);
    const px = new Uint8Array(PW * PH * 4); gl.readPixels(0, 0, PW, PH, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const c = document.createElement('canvas'); c.width = PW; c.height = PH;
    const g = c.getContext('2d')!, im = g.createImageData(PW, PH);
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const s = ((PH - 1 - y) * PW + x) * 4, d = (y * PW + x) * 4, a = px[s + 3];
      if (a) { for (let k = 0; k < 3; k++) im.data[d + k] = Math.min(255, (px[s + k] * 255) / a); im.data[d + 3] = a; }
    }
    g.putImageData(im, 0, 0);
    const url = c.toDataURL(); this.photos.set(key, url); return url;
  }

  private sprites(n: number, light: (u: U) => void) {
    if (!n) return;
    const gl = this.gl, u = this.use('sprite', null); light(u);
    gl.bindVertexArray(this.sprVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.sprBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spr, 0, n * 7);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }

  private plants(world: World, to: Target | null, mode: 0 | 1, light: (u: U) => void, ox: number, oy: number) {
    const gl = this.gl; gl.bindVertexArray(this.empty);
    const small = [...world.pads].sort((a, b) => a.r - b.r);
    let u = this.use('pad', to); light(u); this.tex(u, 'uNoise', 0, this.noise);
    const each = (m: number, dx: number, dy: number) => { gl.uniform1i(u.uMode, m); for (const a of small) { gl.uniform4f(u.uObj, a.x + dx, a.y + dy, a.r, a.rot); gl.uniform1f(u.uSeed, a.seed); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } };
    if (mode === 0) for (const a of small) for (const m of [2, 0]) { gl.uniform1i(u.uMode, m); gl.uniform4f(u.uObj, a.x + (m ? 0.05 : 0), a.y - (m ? 0.07 : 0), a.r, a.rot); gl.uniform1f(u.uSeed, a.seed); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    else each(1, ox, oy);
    u = this.use('flower', to); light(u); this.tex(u, 'uNoise', 0, this.noise);
    gl.uniform1i(u.uKind, 0); gl.uniform1i(u.uMode, mode); gl.uniform1f(u.uOpen, this.opened); gl.uniform1f(u.uT, world.time);
    for (const f of world.flowers) { gl.uniform4f(u.uObj, f.x + ox, f.y + oy, f.r, f.rot); gl.uniform1f(u.uTint, f.tint); gl.uniform1f(u.uSeed, f.rot * 3); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  }
}
