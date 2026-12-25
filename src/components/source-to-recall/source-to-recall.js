import {
  AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, Scene, ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from 'three';
import { repoCurrent } from './palettes.js';

export const DURATION = 10; // seconds, one seamless loop
export const STILL_TIME = 7.75; // composed frame used for prefers-reduced-motion

// ---------- timing ----------
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (x) => x * x * x * (x * (x * 6 - 15) + 10); // zero velocity at both ends
const ramp = (t, start, end) => ease(clamp01((t - start) / (end - start)));
/** 0 → 1 → 0. Every animated value is built from these, so t=0 equals t=DURATION. */
const span = (t, a, b, c, d) => ramp(t, a, b) * (1 - ramp(t, c, d));

// ---------- geometry ----------
const CORNER = 8;

/** Rounded slab whose size can change every frame without distorting its corners. */
class Slab extends Mesh {
  constructor(material, depth) {
    const dirs = [];
    for (let q = 0; q < 4; q++) {
      const sx = q === 0 || q === 3 ? 1 : -1;
      const sy = q < 2 ? 1 : -1;
      for (let i = 0; i <= CORNER; i++) {
        const a = (q + i / CORNER) * Math.PI / 2;
        dirs.push([sx, sy, Math.cos(a), Math.sin(a)]);
      }
    }
    const n = dirs.length;
    // Four rings: front face, front edge, back edge, back face.
    const normals = [];
    const index = [];
    for (let i = 0; i < n; i++) normals.push(0, 0, 1);
    for (const [, , cx, cy] of dirs) normals.push(cx, cy, 0);
    for (const [, , cx, cy] of dirs) normals.push(cx, cy, 0);
    for (let i = 0; i < n; i++) normals.push(0, 0, -1);
    for (let i = 1; i < n - 1; i++) {
      index.push(0, i, i + 1);
      index.push(3 * n, 3 * n + i + 1, 3 * n + i);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      index.push(n + i, 2 * n + i, n + j, n + j, 2 * n + i, 2 * n + j);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(n * 12), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setIndex(index);
    super(geometry, material);
    this.dirs = dirs;
    this.depth = depth;
    this.frustumCulled = false;
  }

  size(w, h, r) {
    this.visible = w > 0.012 && h > 0.012;
    if (!this.visible || (this.w === w && this.h === h && this.r === r)) return this;
    Object.assign(this, { w, h, r });
    const rr = Math.min(r, w / 2, h / 2);
    const p = this.geometry.attributes.position;
    const n = this.dirs.length;
    this.dirs.forEach(([sx, sy, cx, cy], i) => {
      const x = sx * (w / 2 - rr) + cx * rr;
      const y = sy * (h / 2 - rr) + cy * rr;
      const z = this.depth / 2;
      p.setXYZ(i, x, y, z);
      p.setXYZ(n + i, x, y, z);
      p.setXYZ(2 * n + i, x, y, -z);
      p.setXYZ(3 * n + i, x, y, -z);
    });
    p.needsUpdate = true;
    return this;
  }
}

const SEG = 48;
const RAD = 8;

/** Round-ended tube along a cubic curve, trimmed to [u0, u1] and rebuilt in place. */
class Thread extends Mesh {
  constructor(material) {
    const rings = SEG + 1;
    const index = [];
    for (let s = 0; s < SEG; s++) for (let r = 0; r < RAD; r++) {
      const a = s * RAD + r;
      const b = s * RAD + (r + 1) % RAD;
      index.push(a, b, a + RAD, b, b + RAD, a + RAD);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(rings * RAD * 3), 3));
    geometry.setIndex(index);
    super(geometry, material);
    this.frustumCulled = false;
    this.c = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    this.pt = new Vector3();
    this.tan = new Vector3();
    this.side = new Vector3();
    this.up = new Vector3();
  }

  at(u, out) {
    const [a, b, c, d] = this.c;
    const v = 1 - u;
    return out.set(0, 0, 0).addScaledVector(a, v * v * v).addScaledVector(b, 3 * v * v * u)
      .addScaledVector(c, 3 * v * u * u).addScaledVector(d, u * u * u);
  }

  trim(u0, u1, radius, taper = true) {
    this.visible = u1 - u0 > 0.004;
    if (!this.visible) return;
    const p = this.geometry.attributes.position;
    for (let s = 0; s <= SEG; s++) {
      const k = s / SEG;
      const u = lerp(u0, u1, k);
      this.at(Math.min(1, u + 0.002), this.tan).sub(this.at(Math.max(0, u - 0.002), this.pt)).normalize();
      this.at(u, this.pt);
      this.side.set(-this.tan.y, this.tan.x, 0).normalize();
      this.up.crossVectors(this.tan, this.side);
      const cap = !taper ? 1 : Math.min(1, Math.sqrt(Math.min(k, 1 - k) * 30));
      for (let r = 0; r < RAD; r++) {
        const a = r / RAD * Math.PI * 2;
        const c = Math.cos(a) * radius * cap;
        const q = Math.sin(a) * radius * cap;
        p.setXYZ(s * RAD + r, this.pt.x + this.side.x * c + this.up.x * q,
          this.pt.y + this.side.y * c + this.up.y * q, this.pt.z + this.side.z * c + this.up.z * q);
      }
    }
    p.needsUpdate = true;
  }
}

// ---------- layout ----------
const PAGE = { w: 2.8, h: 3.7 };
const LINE_H = 0.2;
// y, width, is this an evidence line?
const ROWS = [[0.72, 2.05, true], [0.31, 1.6, false], [-0.1, 2.05, true], [-0.51, 1.75, false], [-0.92, 2.05, true], [-1.33, 1.2, false]];
const HERO = 1;
const KEY = 0.8; // share of light that casts shadows; the rest is ambient
// `rows` picks the source line of each slip so that no two links cross.
const LAYOUTS = {
  wide: {
    fit: [8.9, 5.0], page: [-2.75, 0], pageScale: 1, tray: [1.75, 0, 4.7, 4.1],
    rows: [2, 0, 4], fan: [[0.95, 0, 0], [0.55, 1.45, 0.2], [0.55, -1.45, -0.2]],
    module: [[0.6, -0.95], [1.75, 0.95], [2.9, -0.95]], card: [1.75, 1.3],
    hero: [1.75, 0, 1.25], heroSize: [2.2, 2.85],
  },
  tall: {
    fit: [4.9, 8.0], page: [0, 2.12], pageScale: 0.92, tray: [0, -1.95, 4.5, 3.5],
    rows: [0, 4, 2], fan: [[-1.4, -1.05, 0.2], [0, -1.4, 0], [1.4, -1.05, -0.2]],
    module: [[-1.08, -2.75], [0, -1.12], [1.08, -2.75]], card: [1.65, 1.2],
    hero: [0, -1.95, 1.0], heroSize: [2.2, 2.7],
  },
};

/**
 * Mounts the animation in `container` and returns its controls.
 * Throws if WebGL is unavailable, so the host can keep its own fallback.
 */
export function createSourceToRecall(container, options = {}) {
  const {
    palette: paletteOption, layout = 'auto', transparent = false, autoplay = true,
    reducedMotion = 'auto', maxPixelRatio = 2, label = '',
  } = options;
  const palette = { ...repoCurrent, ...paletteOption };

  const renderer = new WebGLRenderer({ antialias: true, alpha: transparent, powerPreference: 'low-power' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  if (label) { canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', label); }
  else canvas.setAttribute('aria-hidden', 'true');
  container.appendChild(canvas);

  const scene = new Scene();
  if (!transparent) scene.background = new Color(palette.background);
  const camera = new PerspectiveCamera(24, 1, 1, 60);

  // A camera-facing surface receives exactly PI of light, so brand hexes render true.
  const sun = new DirectionalLight('#ffffff', 1);
  sun.position.set(-2.6, 3.7, 9.5);
  sun.intensity = KEY / (sun.position.z / sun.position.length());
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 20 });
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, new AmbientLight('#ffffff', Math.PI - KEY));

  const lit = (c) => new MeshLambertMaterial({ color: c });
  const flat = (c, opacity = 1) => new MeshBasicMaterial({ color: c, transparent: opacity < 1, opacity, depthWrite: opacity === 1 });
  const colors = Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, new Color(v)]));
  const mat = {
    surface: lit(palette.surface), tray: lit(palette.tray), line: lit(palette.line),
    evidence: lit(palette.evidence), ink: lit(palette.ink), accent: flat(palette.accent),
    thread: flat(palette.evidence), halo: flat(palette.accent, 0.16),
  };
  const slab = (material, depth, parent, cast = false) => {
    const s = new Slab(material, depth);
    s.castShadow = cast;
    s.receiveShadow = true;
    parent.add(s);
    return s;
  };

  const ground = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ color: palette.shadow, opacity: 0.13 }));
  ground.position.z = -0.5;
  ground.receiveShadow = true;
  scene.add(ground);

  // The page, with its evidence lines. It never loses them: slips are copies.
  const page = new Group();
  scene.add(page);
  slab(mat.surface, 0.1, page, true).size(PAGE.w, PAGE.h, 0.24);
  const title = slab(mat.ink, 0.03, page).size(1.25, 0.26, 0.13);
  title.position.set(-0.4, 1.28, 0.06);
  const rows = ROWS.map(([y, w, isEvidence]) => {
    const s = slab(isEvidence ? lit(palette.evidence) : mat.line, 0.03, page).size(w, LINE_H, 0.1);
    s.position.set(-1.025 + w / 2, y, 0.06);
    return s;
  });
  const sourceHalo = slab(mat.halo, 0.01, page);
  sourceHalo.receiveShadow = false;

  const tray = slab(mat.tray, 0.08, scene, true);

  // Three evidence slips. Each starts exactly on top of its own line on the page.
  const cards = [0, 1, 2].map((i) => {
    const group = new Group();
    group.rotation.order = 'ZYX';
    scene.add(group);
    const face = lit(palette.evidence);
    const body = slab(face, 0.09, group, true);
    const bars = [slab(i === HERO ? lit(palette.evidence) : mat.evidence, 0.02, group),
      slab(mat.line, 0.02, group), slab(mat.line, 0.02, group)];
    return { group, face, body, bars, w: 0, h: 0 };
  });
  const hero = cards[HERO];

  // Practice side of the hero slip: a question shape and an empty answer slot.
  const back = new Group();
  back.rotation.y = Math.PI;
  back.position.z = -0.055;
  hero.group.add(back);
  const hook = new Thread(mat.accent);
  const stem = new Thread(mat.accent);
  const dot = new Mesh(new SphereGeometry(0.115, 20, 14), mat.accent);
  // Hook of the question shape, as two cubic curves.
  hook.c[0].set(-0.36, 0.72, 0); hook.c[1].set(-0.36, 1.32, 0); hook.c[2].set(0.72, 1.36, 0); hook.c[3].set(0.3, 0.5, 0);
  stem.c[0].set(0.3, 0.5, 0); stem.c[1].set(0.2, 0.3, 0); stem.c[2].set(0, 0.33, 0); stem.c[3].set(0, 0.08, 0);
  hook.trim(0, 1, 0.085, false); stem.trim(0, 1, 0.085, false);
  for (const end of [hook.c[0], hook.c[3], stem.c[3]]) {
    const cap = new Mesh(new SphereGeometry(0.085, 20, 14), mat.accent);
    cap.position.copy(end);
    back.add(cap);
  }
  dot.position.set(0, -0.2, 0); dot.scale.z = 0.5;
  back.add(hook, stem, dot);
  const slot = new Group();
  slot.position.y = -0.83;
  back.add(slot);
  const dash = (x, y, w, h) => { slab(mat.evidence, 0.02, slot).size(w, h, 0.025).position.set(x, y, 0); };
  for (let i = 0; i < 7; i++) for (const y of [-0.24, 0.24]) dash(-0.78 + i * 0.26, y, 0.15, 0.05);
  for (const x of [-0.84, 0.84]) dash(x, 0, 0.05, 0.2);

  // Links: line → slip (neutral), slip → slip (module), hero → exact source (lit).
  const threads = cards.map(() => new Thread(mat.thread));
  const joints = [0, 2].map((i) => ({ i, line: new Thread(mat.thread) }));
  const lit0 = new Thread(mat.accent);
  const lit1 = new Thread(mat.halo);
  lit1.renderOrder = 1;
  const pin = new Mesh(new SphereGeometry(0.13, 20, 14), mat.accent);
  const pulse = new Mesh(new SphereGeometry(0.15, 20, 14), mat.accent);
  scene.add(...threads, ...joints.map((j) => j.line), lit0, lit1, pin, pulse);

  let L = LAYOUTS.wide;
  let distance = 20;
  let time = 0;

  const from = new Vector3();
  const to = new Vector3();
  /** Aim a thread from its page line to just inside the near edge of a slip. */
  function aim(thread, i) {
    const card = cards[i];
    const g = card.group.position;
    const c = thread.c;
    const side = L === LAYOUTS.tall && i === 0 ? -1 : 1; // phone: the left slip links from the left margin
    from.set(1.025 * side, ROWS[L.rows[i]][0], 0.09).applyMatrix4(page.matrix);
    c[0].copy(from);
    if (L === LAYOUTS.wide) {
      to.set(g.x - card.w / 2 + 0.12, g.y, g.z - 0.06);
      const d = Math.max(0.2, (to.x - from.x) * 0.5);
      c[1].set(from.x + d, from.y, from.z + 0.1);
      c[2].set(to.x - d, to.y, i === 2 ? -0.3 : to.z); // the lowest link passes under its neighbour
    } else {
      // Leave through the page margin, then drop into the top of the slip.
      to.set(g.x + (i === HERO ? 0.3 * card.w : 0), g.y + card.h / 2 - 0.12, g.z - 0.06);
      const d = Math.max(0.1, (from.y - to.y) * 0.5);
      c[1].set(from.x + side * Math.min(1, d), from.y, from.z + 0.15);
      c[2].set(to.x + side * Math.min(0.35, d), to.y + d, to.z);
    }
    c[3].copy(to);
  }

  function pose(t) {
    const out = span(t, 0.8, 2.2, 8.6, 9.8);
    const tau = t / DURATION * Math.PI * 2;
    page.position.set(L.page[0] * out, L.page[1] * out, 0);
    page.scale.setScalar(lerp(1.12, L.pageScale, out));
    page.rotation.z = -0.035 * Math.sin(Math.PI * out);
    page.updateMatrix();

    const formed = ramp(t, 3.0, 4.2);
    const forward = span(t, 4.7, 5.8, 8.45, 9.3);
    const answer = span(t, 5.5, 6.5, 8.35, 9.2); // how much of the practice side is showing
    const glow = span(t, 7.0, 7.4, 8.2, 8.7);

    const trayIn = span(t, 3.0, 4.1, 8.5, 9.3);
    tray.position.set(L.tray[0], L.tray[1], -0.28);
    tray.size(L.tray[2] * lerp(0.3, 1, trayIn) * Math.min(1, trayIn * 8), L.tray[3] * lerp(0.3, 1, trayIn) * Math.min(1, trayIn * 8), 0.34);

    cards.forEach((card, i) => {
      const row = L.rows[i];
      const lift = span(t, 1.0 + i * 0.18, 2.5 + i * 0.18, 8.5 + (2 - i) * 0.08, 9.7);
      const f = i === HERO ? forward : 0;
      const sx = page.scale.x;
      from.set(0, ROWS[row][0], 0.065).applyMatrix4(page.matrix);
      const fx = lerp(L.fan[i][0], L.module[i][0], formed);
      const fy = lerp(L.fan[i][1], L.module[i][1], formed);
      const g = card.group;
      g.position.set(
        lerp(lerp(from.x, fx, lift), L.hero[0], f),
        lerp(lerp(from.y, fy, lift), L.hero[1], f),
        lerp(lerp(from.z, 0.05, lift) + 0.7 * Math.sin(Math.PI * lift), L.hero[2], f),
      );
      const settle = lift * (1 - formed);
      g.rotation.z = lerp(page.rotation.z, 0, lift) + L.fan[i][2] * settle;
      // The hero keeps turning the same way: 0 → 180° to ask, 180 → 360° to go home.
      const turn = i === HERO ? (t < 7.5 ? ramp(t, 5.5, 6.5) : 1 + ramp(t, 8.35, 9.2)) * Math.PI : 0;
      g.rotation.y = turn;
      card.w = lerp(lerp(2.05 * sx, L.card[0], lift), L.heroSize[0], f);
      card.h = lerp(lerp(LINE_H * sx, L.card[1], lift), L.heroSize[1], f);
      card.body.size(card.w, card.h, lerp(0.1 * sx, 0.24, lift));
      card.body.castShadow = lift > 0.02;
      g.visible = lift > 0;
      card.face.color.lerpColors(colors.evidence, colors.surface, clamp01(lift * 1.8));
      const show = clamp01((lift - 0.45) / 0.55);
      const inner = card.w - 0.5;
      [[0.24, 1, 0.2], [-0.06, 0.8, 0.14], [-0.3, 0.55, 0.14]].forEach(([y, k, h], b) => {
        const bar = card.bars[b].size(inner * k * show, h * (1 + f * 0.25), 0.1);
        bar.position.set(-inner / 2 + inner * k * show / 2, y * card.h / 1.05, 0.055);
      });
    });
    hero.bars[0].material.color.lerpColors(colors.evidence, colors.accent, forward);
    back.visible = answer > 0.02;
    back.scale.setScalar(Math.max(0.01, hero.w / L.heroSize[0]));

    // Neutral threads tie each slip to its line until the hero takes over.
    threads.forEach((thread, i) => {
      aim(thread, i);
      thread.trim(0, span(t, 1.5 + i * 0.18, 2.6 + i * 0.18, 4.4, 5.1), 0.028);
    });
    const joined = span(t, 3.7, 4.6, 8.3, 8.7);
    joints.forEach(({ i, line }) => {
      const a = L.module[HERO];
      const b = cards[i].group.position;
      line.c[0].set(a[0], a[1], -0.1);
      line.c[1].set(a[0], (a[1] + b.y) / 2 - 0.1, -0.1);
      line.c[2].set(b.x, (a[1] + b.y) / 2 + 0.1, -0.1);
      line.c[3].set(b.x, b.y, -0.1);
      line.trim(0, joined, 0.045);
    });

    // The lit link runs from the question back to the exact line it came from.
    aim(lit0, HERO);
    lit0.c.forEach((v, k) => lit1.c[k].copy(v));
    lit1.c[3].z -= 0.2; // tuck the wide halo fully behind the slip
    const reach = ramp(t, 6.4, 7.2);
    const leave = ramp(t, 8.15, 8.65);
    lit0.trim(1 - reach, 1 - leave, 0.05);
    lit1.trim(1 - reach, 1 - leave, 0.15);
    pin.visible = reach > 0.98 && leave < 0.98;
    pin.position.copy(lit0.c[0]);
    pin.scale.setScalar(Math.max(0.01, glow));
    const travel = ramp(t, 7.2, 8.1);
    pulse.visible = travel > 0 && travel < 1;
    lit0.at(1 - travel, pulse.position);
    pulse.scale.setScalar(Math.max(0.01, Math.sin(Math.PI * travel)));
    const source = L.rows[HERO];
    ROWS.forEach((row, i) => {
      if (row[2]) rows[i].material.color.lerpColors(colors.evidence, colors.accent, i === source ? glow : 0);
    });
    sourceHalo.position.set(0, ROWS[source][0], 0.056);
    sourceHalo.size(2.4 * glow, 0.46 * glow, 0.23);

    // Slow drift, periodic over the loop.
    camera.position.set(Math.sin(tau) * 0.45, -0.5 + Math.cos(tau) * 0.2, distance);
    camera.lookAt(0, 0, 0);
  }

  let disposed = false;
  function render() {
    if (disposed) return;
    pose(time);
    renderer.render(scene, camera);
  }

  function resize() {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const aspect = w / h;
    L = LAYOUTS[layout === 'auto' ? (aspect < 1 ? 'tall' : 'wide') : layout];
    renderer.setPixelRatio(Math.min(maxPixelRatio, globalThis.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const half = Math.tan(camera.fov * Math.PI / 360);
    distance = Math.max(L.fit[1] / 2 / half, L.fit[0] / 2 / half / aspect) + 0.6;
    render();
  }

  // ---------- playback ----------
  let wanted = autoplay;
  let onscreen = true;
  let raf = 0;
  let last = 0;
  const query = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const isStill = () => (reducedMotion === 'auto' ? !!query?.matches : !!reducedMotion);
  function frame(now) {
    raf = requestAnimationFrame(frame);
    time = (time + Math.min(0.1, (now - last) / 1000)) % DURATION;
    last = now;
    render();
  }
  function sync() {
    const run = !disposed && wanted && onscreen && !document.hidden && !isStill();
    if (run && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  function onMotionChange() {
    if (isStill()) time = STILL_TIME;
    sync();
    render();
  }
  const sizeObserver = new ResizeObserver(resize);
  sizeObserver.observe(container);
  const viewObserver = new IntersectionObserver(([e]) => { onscreen = e.isIntersecting; sync(); });
  viewObserver.observe(container);
  document.addEventListener('visibilitychange', sync);
  query?.addEventListener('change', onMotionChange);
  canvas.addEventListener('webglcontextrestored', render);

  if (isStill()) time = STILL_TIME;
  resize();
  sync();

  return {
    canvas,
    duration: DURATION,
    get time() { return time; },
    get playing() { return raf !== 0; },
    play() { wanted = true; sync(); },
    pause() { wanted = false; sync(); },
    /** Show one exact moment, in seconds. Does not change play/pause. */
    seek(seconds) { time = ((seconds % DURATION) + DURATION) % DURATION; render(); },
    resize,
    dispose() {
      if (disposed) return;
      disposed = true;
      sync();
      sizeObserver.disconnect();
      viewObserver.disconnect();
      document.removeEventListener('visibilitychange', sync);
      query?.removeEventListener('change', onMotionChange);
      canvas.removeEventListener('webglcontextrestored', render);
      const materials = new Set(Object.values(mat));
      scene.traverse((o) => { o.geometry?.dispose(); if (o.material) materials.add(o.material); });
      materials.forEach((m) => m.dispose());
      sun.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
