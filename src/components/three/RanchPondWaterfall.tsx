'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FittedGlb } from './GlbModel';
import { RANCH_MODELS } from './ranchModels';

// ================================================================
// 牧場の島の池・小川・滝
//
// 水はコードで描く（アニメ調のシェーダー）。
// 池の器（縁の石・小川の溝）は TRELLIS.2 の .glb（ranchModels.ts の pondBasin）。
// 読み込めないときは丸い石を並べた簡易モデルを出す。滝が流れる崖も .glb（waterfallCliff）。
//
// 座標は「池 → 島の縁 → 岩盤側面」が +X になるように回したローカル座標。
// ================================================================

export const WATERFALL_ANGLE = 0.58; // 池〜崖の落ち口の方角（rad）

// 池の水面の中心と半径（x: 小川の方向, z: 横）。池の器の .glb の内側に合わせた値
const POND_X = 5.02;
const POND_RADIUS_X = 1.3;
const POND_RADIUS_Z = 0.95;
const WATER_Y = 0.252;
// 池の器の .glb を置く位置（器の中心。小川の溝の先が島の縁に来る）
const POND_BASIN_X = 5.2;
const POND_BASIN_Y = 0.16;

/** 池の中心（ローカル x）と、草むらを置かない半径。RanchDioramaScene の草むらの配置で使う */
export const POND_CENTER_LOCAL_X = POND_X;
export const POND_BASIN_RADIUS = 1.9;
// 簡易モデルの縁の石を並べる半径
const POND_RADIUS = 1.28;

// 水の色（池・小川・滝で共通）
const WATER_COLORS = {
  deep: '#1679c4',
  mid: '#36b2ee',
  shallow: '#8fe3fb',
  foam: '#ffffff',
};

// ---------------------------------------------------------------
// シェーダー（共通のノイズ）
// ---------------------------------------------------------------
const NOISE_GLSL = /* glsl */ `
  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
`;

const BASIC_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// 池：中央が濃く縁が明るい水面＋ゆっくり動く波紋の線＋岩に沿った白い泡の輪
const POND_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  varying vec2 vUv;
  ${NOISE_GLSL}
  void main() {
    vec2 p = vUv * 2.0 - 1.0; // x: 小川の方向, y: 横
    float d = length(p);
    float a = atan(p.y, p.x);
    float t = uTime;

    vec3 col = mix(uDeep, uMid, smoothstep(0.0, 0.75, d));
    col = mix(col, uShallow, smoothstep(0.62, 0.92, d));

    // 等高線のような波紋の線（ノイズの帯）
    float n = vnoise(p * 2.4 + vec2(t * 0.11, -t * 0.08)) + 0.5 * vnoise(p * 4.8 - vec2(t * 0.14, t * 0.1));
    float band = fract(n * 2.6);
    float line = smoothstep(0.0, 0.05, band) * (1.0 - smoothstep(0.05, 0.12, band));
    col = mix(col, uShallow + 0.15, line * 0.22 * (1.0 - smoothstep(0.7, 0.88, d)));

    // 2か所から広がる輪
    for (int i = 0; i < 2; i++) {
      vec2 c = i == 0 ? vec2(-0.32, 0.22) : vec2(0.18, -0.38);
      float ph = fract(t * 0.32 + float(i) * 0.5);
      float r = length(p - c);
      float ring = 1.0 - smoothstep(0.0, 0.025, abs(r - ph * 0.55));
      col = mix(col, uFoam, ring * (1.0 - ph) * 0.45);
    }

    // きらめき
    float s = vnoise(p * 8.0 + vec2(t * 0.5, t * 0.35));
    col += step(0.88, s) * 0.28 * (1.0 - smoothstep(0.7, 0.85, d));

    // 縁の泡（小川への出口は空ける）
    float edge = 0.86 + 0.035 * sin(a * 11.0 + t * 1.6) + 0.04 * (vnoise(vec2(a * 3.0, t * 0.6)) - 0.5);
    float foam = smoothstep(edge, edge + 0.03, d);
    float mouth = p.x > 0.0 ? smoothstep(0.3, 0.55, abs(p.y)) : 1.0;
    col = mix(col, uFoam, foam * 0.9 * mouth);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// 小川：流れる向きに伸びた白い筋＋岸の泡。池の側は池の色に溶け込ませる
const STREAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uMid;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  varying vec2 vUv;
  ${NOISE_GLSL}
  void main() {
    float t = uTime;
    float across = abs(vUv.y - 0.5) * 2.0;
    vec3 col = mix(uMid, uShallow, smoothstep(0.2, 0.9, across));

    float n = vnoise(vec2(vUv.x * 2.5 - t * 1.5, vUv.y * 10.0));
    float streak = smoothstep(0.68, 0.74, n);
    col = mix(col, uFoam, streak * 0.75);

    float bank = 0.8 + 0.06 * sin(vUv.x * 18.0 - t * 4.0) + 0.06 * vnoise(vec2(vUv.x * 6.0 - t * 2.0, 3.0));
    col = mix(col, uFoam, smoothstep(bank, bank + 0.06, across) * 0.9);

    float alpha = smoothstep(0.0, 0.35, vUv.x) * (1.0 - smoothstep(0.93, 1.0, across));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// 滝：落ちる向きに流れる筋。段に当たるところ（aFoam）は白く泡立つ。下の端は霧に消える
const FALL_VERTEX = /* glsl */ `
  attribute float aFoam;
  varying vec2 vUv;
  varying float vFoam;
  void main() {
    vUv = uv;
    vFoam = aFoam;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FALL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uLength;
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  varying vec2 vUv;   // x: 横 (0..1), y: 流れに沿った長さ
  varying float vFoam;
  ${NOISE_GLSL}
  void main() {
    float t = uTime;
    float across = abs(vUv.x - 0.5) * 2.0;
    float s = vUv.y;

    vec3 col = mix(uShallow, uMid, smoothstep(0.0, 0.6, across));
    col = mix(col, uDeep, smoothstep(0.75, 1.0, across) * 0.45);

    // 縦に流れる筋（2層）
    float n1 = vnoise(vec2(vUv.x * 9.0, s * 1.1 - t * 2.4));
    float n2 = vnoise(vec2(vUv.x * 17.0 + 4.0, s * 2.0 - t * 3.3));
    col = mix(col, uFoam, smoothstep(0.62, 0.7, n1) * 0.8);
    col = mix(col, uShallow + 0.1, smoothstep(0.7, 0.76, n2) * 0.6);

    // 段に当たるところの泡
    float fn = vnoise(vec2(vUv.x * 12.0, s * 6.0 - t * 3.0));
    float foam = smoothstep(0.35, 0.6, vFoam + (fn - 0.5) * 0.7);
    col = mix(col, uFoam, foam);

    // 両端のギザギザの白いふち
    float rag = 0.86 + 0.08 * vnoise(vec2(s * 5.0 - t * 2.6, vUv.x * 3.0));
    col = mix(col, uFoam, smoothstep(rag, rag + 0.05, across) * 0.85);

    float alpha = 0.94;
    alpha *= 1.0 - smoothstep(0.96, 1.0, across + (vnoise(vec2(s * 7.0 - t * 3.0, 1.0)) - 0.5) * 0.06);
    alpha *= 1.0 - smoothstep(uLength - 0.12, uLength, s);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------
// 滝の通り道（ローカル x: 外向き, y: 上）と泡の強さ
// 崖の .glb（ranchModels.ts の waterfallCliff）の水路の段に合わせてある。
// 崖を CLIFF_X / CLIFF_BASE_Y に置いたとき、水路の段の上面は
//   1段目 y≈-0.60（x 7.26〜7.71） / 2段目 y≈-1.41（x 7.82〜8.27） / 3段目 y≈-2.22（x 8.38〜8.95）
// ---------------------------------------------------------------
/** 崖の .glb を置く位置（モデルの奥行きの中心 / 底の高さ） */
const CLIFF_X = 7.37;
const CLIFF_BASE_Y = -2.85;

const FALL_PATH: { p: [number, number]; foam: number }[] = [
  { p: [6.93, WATER_Y + 0.006], foam: 0 },
  { p: [7.08, 0.25], foam: 0.1 },
  { p: [7.17, 0.18], foam: 0.3 },
  { p: [7.2, 0.0], foam: 0.05 },
  { p: [7.22, -0.35], foam: 0 },
  { p: [7.25, -0.56], foam: 0.95 },
  { p: [7.45, -0.56], foam: 0.7 },
  { p: [7.66, -0.58], foam: 0.35 },
  { p: [7.74, -0.72], foam: 0.1 },
  { p: [7.77, -1.1], foam: 0 },
  { p: [7.8, -1.37], foam: 0.95 },
  { p: [8.0, -1.37], foam: 0.7 },
  { p: [8.22, -1.39], foam: 0.35 },
  { p: [8.3, -1.55], foam: 0.1 },
  { p: [8.33, -1.9], foam: 0 },
  { p: [8.36, -2.18], foam: 0.95 },
  { p: [8.6, -2.18], foam: 0.7 },
  { p: [8.9, -2.2], foam: 0.35 },
  { p: [8.98, -2.4], foam: 0.1 },
  { p: [9.02, -2.58], foam: 0.2 },
  { p: [9.04, -2.68], foam: 1 },
];

/** 滝つぼ（岩の輪の .glb ＋ 水面）。最後の落水がここに落ちる */
const PLUNGE_X = 9.04;
const PLUNGE_WATER_Y = -2.7;
/** 崖と滝つぼを乗せる下の島（浮島のモデル）。上面が崖の底（CLIFF_BASE_Y）と同じ高さに来る */
const BASE_ISLAND_X = 8.3;
const BASE_ISLAND_TOP_Y = CLIFF_BASE_Y - 0.03;
const PLUNGE_WATER_RADIUS = 0.95;

// 泡が立つところ（しぶき・泡の塊を置く）
const SPLASH_POINTS: [number, number][] = [
  [7.27, -0.54],
  [7.82, -1.35],
  [8.38, -2.16],
  [9.04, -2.66],
];

function buildFallGeometry() {
  const curve = new THREE.CatmullRomCurve3(
    FALL_PATH.map(({ p }) => new THREE.Vector3(p[0], p[1], 0)),
    false,
    'catmullrom',
    0.35
  );
  const steps = 160;
  const across = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const foams: number[] = [];
  const indices: number[] = [];
  let length = 0;
  let prev = curve.getPoint(0);

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const pt = curve.getPoint(u);
    length += pt.distanceTo(prev);
    prev = pt;
    const tan = curve.getTangent(u);
    // 流れの外側（崖と反対）を向く法線
    const nx = -tan.y;
    const ny = tan.x;
    const k = u * (FALL_PATH.length - 1);
    const i0 = Math.floor(k);
    const i1 = Math.min(i0 + 1, FALL_PATH.length - 1);
    const foam = THREE.MathUtils.lerp(FALL_PATH[i0].foam, FALL_PATH[i1].foam, k - i0);
    // 下に行くほど少し広がる
    const width = 1.0 + u * 0.22;
    for (let j = 0; j <= across; j++) {
      const v = j / across;
      const z = (v - 0.5) * width;
      const bulge = 0.05 * (1 - Math.pow(v * 2 - 1, 2));
      positions.push(pt.x + nx * bulge, pt.y + ny * bulge, z);
      uvs.push(v, length);
      foams.push(foam);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j;
      const b = a + across + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aFoam', new THREE.Float32BufferAttribute(foams, 1));
  geo.setIndex(indices);
  return { geo, length };
}

function makeWaterUniforms(time: { value: number }) {
  return {
    uTime: time,
    uDeep: { value: new THREE.Color(WATER_COLORS.deep) },
    uMid: { value: new THREE.Color(WATER_COLORS.mid) },
    uShallow: { value: new THREE.Color(WATER_COLORS.shallow) },
    uFoam: { value: new THREE.Color(WATER_COLORS.foam) },
  };
}

// ---------------------------------------------------------------
// 仮置きの岩（TRELLIS.2 の .glb に差し替える予定）
// ---------------------------------------------------------------
const STONE_COLORS = ['#a8a29e', '#b8ada0', '#9c9389', '#c2b8a8', '#8f8a84'];

function RoundStone({
  position,
  radius,
  color,
  squash = 0.6,
  rotY = 0,
  moss = false,
}: {
  position: [number, number, number];
  radius: number;
  color: string;
  squash?: number;
  rotY?: number;
  moss?: boolean;
}) {
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      <mesh castShadow receiveShadow scale={[1, squash, 0.9]}>
        <icosahedronGeometry args={[radius, 1]} />
        <meshStandardMaterial color={color} roughness={0.92} flatShading />
      </mesh>
      {moss && (
        <mesh position={[-radius * 0.15, radius * squash * 0.72, 0]} scale={[1, 0.35, 0.9]}>
          <icosahedronGeometry args={[radius * 0.62, 1]} />
          <meshStandardMaterial color="#5cae45" roughness={0.9} flatShading />
        </mesh>
      )}
    </group>
  );
}

// 池の縁の石（小川への出口 = +X 方向は空ける）
const POND_RIM_STONES = Array.from({ length: 17 }, (_, i) => {
  const gap = 0.5;
  const a = gap + (i / 16) * (Math.PI * 2 - gap * 2);
  const radius = 0.2 + ((i * 7) % 5) * 0.028;
  const r = POND_RADIUS + 0.08 + ((i * 3) % 4) * 0.025;
  return {
    pos: [Math.cos(a) * r, WATER_Y + 0.02, -Math.sin(a) * r] as [number, number, number],
    radius,
    color: STONE_COLORS[i % STONE_COLORS.length],
    rotY: i * 1.3,
    moss: i % 3 === 0,
  };
});

// 小川の両岸の石（ローカル x 方向に並べる）
const STREAM_BANK_STONES: { pos: [number, number, number]; radius: number }[] = [
  { pos: [6.15, 0.27, -0.66], radius: 0.24 },
  { pos: [6.55, 0.27, -0.7], radius: 0.2 },
  { pos: [6.9, 0.25, -0.66], radius: 0.26 },
  { pos: [6.2, 0.27, 0.68], radius: 0.22 },
  { pos: [6.6, 0.27, 0.7], radius: 0.25 },
  { pos: [6.95, 0.25, 0.64], radius: 0.21 },
];

// 池の器の .glb が読み込めないときの縁の石（座標は器の中心から）
function ProceduralPondRim() {
  return (
    <group position={[-POND_BASIN_X, -POND_BASIN_Y, 0]}>
      <group position={[POND_X, 0, 0]} scale={[POND_RADIUS_X / POND_RADIUS, 1, POND_RADIUS_Z / POND_RADIUS]}>
        {POND_RIM_STONES.map((s, i) => (
          <RoundStone
            key={i}
            position={s.pos}
            radius={s.radius}
            color={s.color}
            rotY={s.rotY}
            moss={s.moss}
          />
        ))}
      </group>
      {STREAM_BANK_STONES.map((s, i) => (
        <RoundStone
          key={i}
          position={s.pos}
          radius={s.radius}
          color={STONE_COLORS[(i + 2) % STONE_COLORS.length]}
          rotY={i * 0.9}
          moss={i % 2 === 0}
        />
      ))}
    </group>
  );
}

// ---------------------------------------------------------------
// 本体
// ---------------------------------------------------------------
const DROPLET_COUNT = 30;

let cachedFallGeometry: { geo: THREE.BufferGeometry; length: number } | null = null;
function getCachedFallGeometry() {
  if (!cachedFallGeometry) {
    cachedFallGeometry = buildFallGeometry();
  }
  return cachedFallGeometry;
}

export const PondAndWaterfall = React.memo(function PondAndWaterfall() {
  const time = useMemo(() => ({ value: 0 }), []);
  const fall = useMemo(() => getCachedFallGeometry(), []);

  const pondMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: makeWaterUniforms(time),
        vertexShader: BASIC_VERTEX,
        fragmentShader: POND_FRAGMENT,
      }),
    [time]
  );
  const streamMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: makeWaterUniforms(time),
        vertexShader: BASIC_VERTEX,
        fragmentShader: STREAM_FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
    [time]
  );
  const fallMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { ...makeWaterUniforms(time), uLength: { value: fall.length } },
        vertexShader: FALL_VERTEX,
        fragmentShader: FALL_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [time, fall.length]
  );

  const splashFoamGeometry = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  const splashFoamMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, flatShading: true, transparent: true, opacity: 0.95 }),
    []
  );
  const splashFoamMatBottom = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, flatShading: true, transparent: true, opacity: 0.75 }),
    []
  );

  useEffect(() => {
    return () => {
      pondMaterial.dispose();
      streamMaterial.dispose();
      fallMaterial.dispose();
      splashFoamGeometry.dispose();
      splashFoamMat.dispose();
      splashFoamMatBottom.dispose();
    };
  }, [pondMaterial, streamMaterial, fallMaterial, splashFoamGeometry, splashFoamMat, splashFoamMatBottom]);

  const padRefs = useRef<(THREE.Group | null)[]>([]);
  const splashRefs = useRef<(THREE.Group | null)[]>([]);
  const dropletsRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const droplets = useMemo(
    () =>
      Array.from({ length: DROPLET_COUNT }, (_, i) => {
        const r = (n: number) => {
          const x = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453;
          return x - Math.floor(x);
        };
        return {
          emitter: i % SPLASH_POINTS.length,
          phase: r(1),
          speed: 0.7 + r(2) * 0.6,
          vx: 0.3 + r(3) * 0.7,
          vy: 0.8 + r(4) * 1.0,
          vz: (r(5) - 0.5) * 1.4,
          size: 0.035 + r(6) * 0.035,
        };
      }),
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    time.value = t;

    padRefs.current.forEach((g, i) => {
      if (!g) return;
      g.position.y = WATER_Y + 0.008 + Math.sin(t * 1.3 + i * 2) * 0.004;
      g.rotation.y = i * 2.1 + Math.sin(t * 0.3 + i) * 0.18;
    });

    splashRefs.current.forEach((g, i) => {
      if (!g) return;
      const s = 1 + Math.sin(t * 5 + i * 1.7) * 0.08;
      g.scale.set(s, 1 + Math.sin(t * 6.3 + i) * 0.12, s);
    });

    const mesh = dropletsRef.current;
    if (mesh) {
      droplets.forEach((d, i) => {
        const [ex, ey] = SPLASH_POINTS[d.emitter];
        const age = (t * d.speed + d.phase) % 1;
        dummy.position.set(
          ex + d.vx * age * 0.6,
          ey + d.vy * age * 0.7 - 2.2 * age * age,
          d.vz * age * 0.6
        );
        dummy.scale.setScalar(d.size * (1 - age * 0.7));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group rotation={[0, -WATERFALL_ANGLE, 0]}>
      {/* ===== 池 ===== */}
      <group position={[POND_X, 0, 0]}>
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, WATER_Y, 0]}
          scale={[POND_RADIUS_X, POND_RADIUS_Z, 1]}
          material={pondMaterial}
        >
          <circleGeometry args={[1, 64]} />
        </mesh>

        {/* 蓮の葉（1枚にピンクの花） */}
        {[
          { x: -0.45, z: 0.4, r: 0.2, flower: true },
          { x: -0.05, z: -0.55, r: 0.16, flower: false },
          { x: -0.7, z: -0.15, r: 0.13, flower: false },
        ].map((pad, i) => (
          <group
            key={i}
            position={[pad.x, WATER_Y + 0.008, pad.z]}
            ref={(el) => {
              padRefs.current[i] = el;
            }}
          >
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[pad.r, 20, 0.35, Math.PI * 2 - 0.5]} />
              <meshStandardMaterial color="#4fae4a" roughness={0.7} side={THREE.DoubleSide} />
            </mesh>
            {pad.flower &&
              [0, 1, 2, 3, 4].map((k) => (
                <mesh
                  key={k}
                  position={[Math.cos(k * 1.256) * 0.045, 0.04, Math.sin(k * 1.256) * 0.045]}
                  rotation={[0, -k * 1.256, 0.6]}
                  scale={[1, 0.45, 0.6]}
                >
                  <sphereGeometry args={[0.055, 8, 6]} />
                  <meshStandardMaterial color="#f9a8d4" roughness={0.6} />
                </mesh>
              ))}
            {pad.flower && (
              <mesh position={[0, 0.05, 0]}>
                <sphereGeometry args={[0.028, 8, 6]} />
                <meshStandardMaterial color="#fde047" roughness={0.6} />
              </mesh>
            )}
          </group>
        ))}

        {/* ガマ（池の奥） */}
        {[
          [-1.2, -0.62],
          [-1.32, -0.4],
          [-1.08, -0.8],
        ].map(([x, z], i) => (
          <group key={i} position={[x, WATER_Y, z]} rotation={[0.08 * (i - 1), 0, 0.1 * (i - 1)]}>
            <mesh position={[0, 0.28 + i * 0.04, 0]}>
              <cylinderGeometry args={[0.012, 0.016, 0.56 + i * 0.08, 5]} />
              <meshStandardMaterial color="#4d9a3a" roughness={0.8} />
            </mesh>
            <mesh position={[0, 0.5 + i * 0.08, 0]}>
              <capsuleGeometry args={[0.032, 0.1, 4, 8]} />
              <meshStandardMaterial color="#8b5a2b" roughness={0.85} />
            </mesh>
          </group>
        ))}
      </group>

      {/* ===== 池の器（縁の石・小川の溝）。読み込めないときは丸い石を並べる ===== */}
      <group position={[POND_BASIN_X, POND_BASIN_Y, 0]}>
        <FittedGlb spec={RANCH_MODELS.pondBasin} cloneMaterials={false} fallback={<ProceduralPondRim />} />
      </group>

      {/* ===== 小川 ===== */}
      <mesh position={[6.38, WATER_Y + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} material={streamMaterial}>
        <planeGeometry args={[1.16, 1.12]} />
      </mesh>

      {/* ===== 滝が流れる崖（.glb）。読み込めないときは出さない ===== */}
      <group position={[CLIFF_X, CLIFF_BASE_Y, 0]}>
        <FittedGlb spec={RANCH_MODELS.waterfallCliff} cloneMaterials={false} />
      </group>

      {/* ===== 滝つぼ（岩の輪＋水面） ===== */}
      <group position={[PLUNGE_X, PLUNGE_WATER_Y, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} material={pondMaterial}>
          <circleGeometry args={[PLUNGE_WATER_RADIUS, 40]} />
        </mesh>
        {/* 岩の輪（内側の石の上端が水面より少し上に来る高さ） */}
        <group position={[0, -0.24, 0]}>
          <FittedGlb spec={RANCH_MODELS.plungeRocks} cloneMaterials={false} />
        </group>
      </group>

      {/* ===== 崖と滝つぼを乗せる下の島（浮島のモデル） ===== */}
      <group
        position={[
          BASE_ISLAND_X,
          BASE_ISLAND_TOP_Y -
            (0.72 / 0.992) * RANCH_MODELS.plungeBase.height * RANCH_MODELS.plungeBase.scaleY,
          0,
        ]}
      >
        <FittedGlb spec={RANCH_MODELS.plungeBase} castShadow={false} cloneMaterials={false} />
      </group>

      {/* ===== 滝（段々に落ちる水） ===== */}
      <mesh geometry={fall.geo} material={fallMaterial} renderOrder={2} />

      {/* 段に当たるところの泡の塊 */}
      {SPLASH_POINTS.map(([x, y], i) => (
        <group
          key={i}
          position={[x + 0.05, y, 0]}
          ref={(el) => {
            splashRefs.current[i] = el;
          }}
        >
          {[
            [0, 0, -0.32, 0.17],
            [0.05, 0.05, 0, 0.2],
            [0, 0, 0.32, 0.16],
            [0.12, -0.03, -0.12, 0.13],
            [0.12, -0.02, 0.18, 0.12],
          ].map(([px, py, pz, r], k) => (
            <mesh
              key={k}
              position={[px, py, pz * (i === SPLASH_POINTS.length - 1 ? 1.25 : 1)]}
              scale={r * (i === SPLASH_POINTS.length - 1 ? 0.75 : 1)}
              geometry={splashFoamGeometry}
              material={i === SPLASH_POINTS.length - 1 ? splashFoamMatBottom : splashFoamMat}
            />
          ))}
        </group>
      ))}

      {/* 飛び散る水しぶき */}
      <instancedMesh ref={dropletsRef} args={[undefined, undefined, DROPLET_COUNT]}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#e0f6ff" roughness={0.4} flatShading />
      </instancedMesh>
    </group>
  );
});
