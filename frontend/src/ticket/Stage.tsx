import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import { H, printTicket, QR_BOX, TEAR, TONE, W, type TicketFace } from "./print";

/** The same rule as the "wide" variant in index.css: words left, ticket right. */
const WIDE = "(min-width: 760px) and (min-aspect-ratio: 11/10)";

/* A ticket is 5 x 2 units. It has two parts that tear apart at SPLIT. */
const TW = 5;
const TH = 2;
const SPLIT = (TEAR / W - 0.5) * TW;

const vertex = /* glsl */ `
uniform float uBend, uWave, uTime, uFrom;
varying vec2 vUv;
varying vec3 vN;
void main() {
  vec3 p = position;
  float x = p.x + uFrom, y = p.y;
  float a = x + .25;
  p.z += uBend * .05 * a * a + uWave * (.05 * sin(x * 1.5 + uTime) + .03 * sin(y * 2. + x * .8 - uTime * .7));
  float dx = uBend * .1 * a + uWave * (.075 * cos(x * 1.5 + uTime) + .024 * cos(y * 2. + x * .8 - uTime * .7));
  float dy = uWave * .06 * cos(y * 2. + x * .8 - uTime * .7);
  vN = normalize(normalMatrix * vec3(-dx, -dy, 1.));
  vUv = vec2(x / ${TW.toFixed(1)} + .5, y / ${TH.toFixed(1)} + .5);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;

const fragment = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uPaper;
uniform float uPrint, uAlpha;
uniform vec4 uQr;
varying vec2 vUv;
varying vec3 vN;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec4 t = texture2D(uMap, vUv);
  vec3 c = t.a > .01 ? t.rgb / t.a : t.rgb;
  if (vUv.x > uQr.x && vUv.x < uQr.z && vUv.y > uQr.y && vUv.y < uQr.w && (uQr.w - vUv.y) / (uQr.w - uQr.y) > uPrint) c = uPaper;
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) { c = mix(uPaper, vec3(1.), .25); n = -n; }
  float light = dot(n, normalize(vec3(-.55, .6, .8)));
  c *= .78 + .3 * max(light, 0.);
  c += .1 * pow(max(dot(n, normalize(vec3(-.3, .34, .9))), 0.), 24.);
  c += (grain(floor(vUv * vec2(900., 360.))) - .5) * .025;
  gl_FragColor = vec4(c, 1.) * t.a * uAlpha;
}`;

type Pose = { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number; bend: number; tear: number; print: number; a: number };
const KEYS = ["x", "y", "z", "rx", "ry", "rz", "s", "bend", "tear", "print", "a"] as const;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: Pose, b: Pose, t: number) => Object.fromEntries(KEYS.map((k) => [k, a[k] + (b[k] - a[k]) * t])) as Pose;

/** Where a ticket lies. rank 0 is on top. step: 0 first screen, 1 pick, 2 pay, 3 walk in. */
function homePose(rank: number, step: number, tall: number, shift: number): Pose {
  const base: Pose = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, bend: 0.5, tear: 0, print: 1, a: 1 };
  const far = { ...base, x: 8, y: 0.6 - rank * 0.4, rz: -0.5, a: 0 };
  const list: Pose[][] = [
    [
      { ...base, x: 1.95, y: -0.42, z: 0.7, rz: 0.15, rx: -0.12, s: 0.94, bend: 1 },
      { ...base, x: 2.05, y: 0.86, rz: -0.13, s: 0.9, bend: 0.3 },
      far,
      far,
    ],
    [
      { ...base, x: 1.9, y: -1.45, z: 0.9, rz: 0.03, s: 0.9, bend: 0.9 },
      { ...base, x: 2.05, y: -0.45, z: 0.5, rz: -0.05, s: 0.87 },
      { ...base, x: 1.9, y: 0.5, z: 0.25, rz: 0.04, s: 0.85 },
      { ...base, x: 2.1, y: 1.4, rz: -0.03, s: 0.83 },
    ],
    [{ ...base, x: 1.88, y: 0, z: 0.8, ry: -0.22, rx: -0.08, rz: 0.03, s: 0.92, bend: 0.7 }, far, far, far],
    [{ ...base, x: 1.5, y: 0.15, z: 0.8, rz: 0.08, s: 0.88, bend: 0.5, tear: 1 }, far, far, far],
  ];
  const p = { ...list[step][Math.min(rank, 3)] };
  if (step < 2 && rank > 3) p.a = 0;
  if (tall) {
    /* On a phone the ticket is over the words, not next to them. */
    p.x = p.x > 5 ? 4 : (p.x - (step === 3 ? 1.66 : 1.95)) * tall;
    p.y = p.y * tall + (step === 0 ? -0.2 : 0.75);
    p.s *= tall;
  } else {
    p.x += shift;
    // a little smaller on less wide screens, so the right edge is not cut
    p.s *= Math.min(1, 0.92 + shift * 0.4);
  }
  return p;
}

/** One ticket in front, the next one behind it. All others wait outside. */
function deckPose(rank: number, tall: number): Pose {
  const p = soloPose(tall);
  if (rank === 0) return { ...p, y: -0.34 * tall, rz: 0.08 };
  if (rank === 1) return { ...p, x: 0.1 * tall, y: 0.5 * tall, z: 0, rz: -0.07, s: tall * 0.96, bend: 0.3 };
  return { ...p, x: 7, y: 1.2, z: 0, rz: -0.5, a: 0 };
}

const soloPose = (tall: number): Pose => ({ x: 0, y: 0, z: 0.5, rx: -0.06, ry: 0, rz: tall ? 0.02 : 0.05, s: tall || 1.85, bend: 0.8, tear: 0, print: 1, a: 1 });

function softShadow() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d")!;
  const d = g.createImageData(256, 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 256; x++) {
      const f = (v: number, n: number, m: number) => ease(clamp(Math.min(v, n - v) / m));
      d.data[(y * 256 + x) * 4 + 3] = 255 * f(x, 255, 44) * f(y, 127, 44);
    }
  g.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
}

type Props = {
  faces: TicketFace[];
  /** 0 to 3 on the home page; changes while you scroll. */
  progress?: RefObject<number>;
  solo?: boolean;
  /** Solo, but the next ticket lies behind the first one. */
  deck?: boolean;
  /** Bring this ticket to the top. */
  pick?: number;
  onOpen?: (index: number) => void;
  onFront?: (index: number) => void;
  /** Change this number to bring the next ticket to the top. */
  turn?: number;
  onFail?: () => void;
};

export default function Stage({ faces, progress, solo: one, deck, pick = 0, onOpen, onFront, turn = 0, onFail }: Props) {
  const solo = one || deck;
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ onOpen, onFront, onFail, next: () => {}, pick: (() => {}) as (i: number) => void });
  live.current.onOpen = onOpen;
  live.current.onFront = onFront;
  live.current.onFail = onFail;
  const key = JSON.stringify(faces);

  useEffect(() => {
    if (turn) live.current.next();
  }, [turn]);

  const want = useRef(pick);
  useEffect(() => {
    want.current = pick;
    live.current.pick(pick);
  }, [pick]);

  useEffect(() => {
    const canvas = ref.current!;
    const list = JSON.parse(key) as TicketFace[];
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      live.current.onFail?.();
      return;
    }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
    camera.position.z = 12;
    let tall = 0;
    let shift = 0;
    let dead = false;
    const size = () => {
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      /* On narrow windows we step back, so that the ticket never leaves the picture. */
      const side = deck ? false : solo ? camera.aspect > 1.4 : matchMedia(WIDE).matches;
      const z = 12 * Math.max(1, (side ? 1.55 : 0.5) / camera.aspect);
      camera.position.z = z;
      /* Without room at the side, the ticket takes 85% of the width. */
      tall = side ? 0 : Math.min(deck ? 1.4 : solo ? 1.1 : 0.85, (z * 0.2493 * camera.aspect * 2 * 0.85) / TW);
      shift = side ? clamp((camera.aspect - 1.6) * 1.1, 0, 1.3) : 0;
      camera.updateProjectionMatrix();
    };
    const watch = new ResizeObserver(size);
    watch.observe(canvas);
    size();

    const shadowMap = softShadow();
    const geoMain = new THREE.PlaneGeometry(SPLIT + TW / 2, TH, 72, 24).translate((SPLIT - TW / 2) / 2, 0, 0);
    const geoStub = new THREE.PlaneGeometry(TW / 2 - SPLIT, TH, 28, 24).translate((TW / 2 - SPLIT) / 2, 0, 0);
    const trash: { dispose(): void }[] = [shadowMap, geoMain, geoStub];
    const [qx, qy, qs] = QR_BOX;

    const tickets = list.map((face, i) => {
      const paper = new THREE.Color().setStyle(TONE[face.tone], THREE.LinearSRGBColorSpace);
      const shared = {
        uMap: { value: null as THREE.Texture | null },
        uPaper: { value: paper },
        uBend: { value: 0.5 },
        uWave: { value: still ? 0.4 : 1 },
        uTime: { value: i * 2 },
        uPrint: { value: 1 },
        uAlpha: { value: 0 },
        uQr: { value: new THREE.Vector4((qx - 4) / W, 1 - (qy + qs + 4) / H, (qx + qs + 4) / W, 1 - (qy - 4) / H) },
      };
      const make = (geo: THREE.BufferGeometry, from: number) => {
        const m = new THREE.ShaderMaterial({
          vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, transparent: true, premultipliedAlpha: true,
          depthTest: false, depthWrite: false, uniforms: { ...shared, uFrom: { value: from } },
          blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        });
        trash.push(m);
        const mesh = new THREE.Mesh(geo, m);
        mesh.userData.i = i;
        return mesh;
      };
      const makeShadow = (w: number, x: number) => {
        const m = new THREE.MeshBasicMaterial({ map: shadowMap, color: 0x1c1014, transparent: true, depthTest: false, depthWrite: false, opacity: 0 });
        const g = new THREE.PlaneGeometry(w + 0.7, TH + 0.7);
        trash.push(m, g);
        const s = new THREE.Mesh(g, m);
        s.position.set(x, 0, 0);
        return s;
      };
      const group = new THREE.Group();
      const stub = new THREE.Group();
      const main = make(geoMain, 0);
      const part = make(geoStub, SPLIT);
      stub.add(part);
      stub.position.x = SPLIT;
      const under = new THREE.Group();
      const shMain = makeShadow(SPLIT + TW / 2, (SPLIT - TW / 2) / 2);
      const shStub = makeShadow(TW / 2 - SPLIT, (SPLIT + TW / 2) / 2);
      under.add(shMain, shStub);
      group.add(main, stub);
      scene.add(under, group);
      printTicket(face, innerWidth < 700 ? 1400 : 2000).then((c) => {
        if (dead) return;
        const t = new THREE.CanvasTexture(c);
        t.premultiplyAlpha = true;
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        shared.uMap.value = t;
        trash.push(t);
      });
      const pose: Pose = { ...soloPose(0), x: still ? 0 : 6, y: solo ? 3.6 : -3.4, rz: 0.9, a: 0, print: solo && !still ? 0 : 1 };
      return { group, stub, under, main, part, shMain, shStub, shared, pose, born: 0 };
    });

    let order = tickets.map((_, i) => i);
    live.current.next = () => {
      order = [...order.slice(1), order[0]];
      live.current.onFront?.(order[0]);
    };

    live.current.pick = (i) => {
      if (i < tickets.length && order[0] !== i) order = [i, ...order.filter((o) => o !== i)];
    };
    live.current.pick(want.current);

    const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
    const ray = new THREE.Raycaster();
    const point = (e: PointerEvent | MouseEvent) => {
      const b = canvas.getBoundingClientRect();
      mouse.x = ((e.clientX - b.left) / b.width) * 2 - 1;
      mouse.y = -(((e.clientY - b.top) / b.height) * 2 - 1);
    };
    const hit = () => {
      ray.setFromCamera(new THREE.Vector2(mouse.x, mouse.y), camera);
      const found = ray.intersectObjects(tickets.flatMap((t) => [t.main, t.part])).map((h) => h.object.userData.i as number);
      return order.find((i) => found.includes(i) && tickets[i].pose.a > 0.5);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      point(e);
      if (live.current.onOpen) canvas.style.cursor = hit() === undefined ? "" : "pointer";
    };
    const click = (e: MouseEvent) => {
      point(e);
      const i = hit();
      if (i === undefined || !live.current.onOpen) return;
      const flat = (progress?.current ?? 0) > 0.5;
      if (i === order[0] || flat) live.current.onOpen(i);
      else {
        order = [i, ...order.filter((o) => o !== i)];
        live.current.onFront?.(i);
      }
    };
    addEventListener("pointermove", move, { passive: true });
    canvas.addEventListener("click", click);

    let seen = true;
    let frame = 0;
    let last = performance.now();
    let time = 0;
    let p = progress?.current ?? 0;
    const draw = (now: number) => {
      frame = seen && !document.hidden ? requestAnimationFrame(draw) : 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;
      p += ((progress?.current ?? 0) - p) * (still ? 1 : 1 - Math.exp(-dt * 9));
      mouse.sx += (mouse.x - mouse.sx) * (1 - Math.exp(-dt * 5));
      mouse.sy += (mouse.y - mouse.sy) * (1 - Math.exp(-dt * 5));
      const step = clamp(Math.floor(p), 0, 2);
      const part = ease(clamp((p - step - 0.12) / 0.76));

      order.forEach((i, rank) => {
        const t = tickets[i];
        if (!t.shared.uMap.value) return;
        t.born ||= time + rank * 0.13;
        if (time < t.born) return;
        const goal = deck ? deckPose(rank, tall) : solo ? soloPose(tall) : mix(homePose(rank, step, tall, shift), homePose(rank, step + 1, tall, shift), part);
        if (!solo) goal.print = rank === 0 && p > 1.02 && p < 2.98 ? clamp((p - 1.55) / 0.45) : 1;
        if (!still) {
          const f = rank === 0 ? 1 : 0.45;
          goal.ry += mouse.sx * 0.2 * f;
          goal.rx -= mouse.sy * 0.16 * f;
          goal.y += Math.sin(time * 0.9 + i) * 0.03;
        }
        const soft = still ? 1 : 1 - Math.exp(-dt * (time - t.born < 1.6 ? 4.2 : 8));
        for (const k of KEYS) t.pose[k] += (goal[k] - t.pose[k]) * (solo && k === "print" ? 1 - Math.exp(-dt * 1.6) : soft);
        const q = t.pose;
        t.group.position.set(q.x, q.y, q.z);
        t.group.rotation.set(q.rx, q.ry, q.rz);
        t.group.scale.setScalar(q.s);
        t.stub.position.set(SPLIT + q.tear * 0.42, -q.tear * 0.5, q.tear * 0.3);
        t.stub.rotation.set(0, q.tear * 0.35, -q.tear * 0.26);
        t.under.position.set(q.x + (0.12 + q.z * 0.16) * q.s, q.y - (0.14 + q.z * 0.26) * q.s, 0);
        t.under.rotation.z = q.rz;
        t.under.scale.setScalar(q.s);
        t.shStub.position.set((SPLIT + TW / 2) / 2 + q.tear * 0.55, -q.tear * 0.62, 0);
        t.shStub.rotation.z = -q.tear * 0.26;
        (t.shMain.material as THREE.MeshBasicMaterial).opacity = (t.shStub.material as THREE.MeshBasicMaterial).opacity = 0.2 * q.a;
        t.shared.uAlpha.value = q.a;
        t.shared.uBend.value = q.bend;
        t.shared.uPrint.value = q.print;
        if (!still) t.shared.uTime.value += dt * 0.8;
        const o = (order.length - rank) * 4;
        t.shMain.renderOrder = t.shStub.renderOrder = o;
        t.main.renderOrder = o + 1;
        t.part.renderOrder = o + 2;
      });
      renderer.render(scene, camera);
    };
    const wake = () => {
      if (!frame && seen && !document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    };
    const look = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      wake();
    });
    look.observe(canvas);
    document.addEventListener("visibilitychange", wake);
    wake();

    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      watch.disconnect();
      look.disconnect();
      removeEventListener("pointermove", move);
      canvas.removeEventListener("click", click);
      document.removeEventListener("visibilitychange", wake);
      trash.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, [key, progress, solo, deck]);

  return <canvas ref={ref} className="stage" aria-hidden="true" />;
}
