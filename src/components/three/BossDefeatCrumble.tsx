'use client';

import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';

// ==========================================
// ボス撃破演出：ボクセルがぼろぼろ崩れる破片 ＆ ゆるキャラ登場
// ==========================================

const GRAVITY = 9.8;
/** 破片が転がり始めてから縮んで消え始めるまでの秒数 */
const PIECE_LIFE = 1.7;
/** 縮んで消えるまでの秒数 */
const PIECE_FADE = 0.7;

export interface CrumbleData {
  count: number;
  pos: Float32Array;
  vel: Float32Array;
  angVel: Float32Array;
  size: Float32Array;
  delay: Float32Array;
  quat: THREE.Quaternion[];
  colors: THREE.Color[];
}

/** .glb の表面から拾う点の数 */
const SURFACE_SAMPLES = 12000;
/** .glb から作る破片の上限（多すぎると重いので、超えたらキューブを大きくして作り直す） */
const MAX_SURFACE_PIECES = 1200;

/**
 * ボスを小さなキューブ群に分割し、frame 座標系での破片データを作る（呼び出し時点の見た目そのままの位置・回転）。
 * - BoxGeometry のメッシュ（簡易ボクセルモデル）は箱ごとに格子に分割する
 * - それ以外のメッシュ（.glb）は表面から点を拾い、格子にそろえたキューブにする。色はテクスチャから読む
 */
export function buildCrumblePieces(
  root: THREE.Object3D,
  frame: THREE.Object3D
): CrumbleData {
  root.updateWorldMatrix(true, true);
  frame.updateWorldMatrix(true, false);
  const inv = frame.matrixWorld.clone().invert();

  const pos: number[] = [];
  const size: number[] = [];
  const quat: THREE.Quaternion[] = [];
  const colors: THREE.Color[] = [];

  const rel = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const offset = new THREE.Vector3();

  const surfaceMeshes: THREE.Mesh[] = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const geo = mesh.geometry as THREE.BoxGeometry;
    if (geo.type !== 'BoxGeometry') {
      surfaceMeshes.push(mesh);
      return;
    }

    rel.multiplyMatrices(inv, mesh.matrixWorld);
    rel.decompose(p, q, s);
    const w = geo.parameters.width * s.x;
    const h = geo.parameters.height * s.y;
    const d = geo.parameters.depth * s.z;

    const chunk = THREE.MathUtils.clamp(Math.max(w, h, d) / 4, 0.16, 0.32);
    const nx = Math.max(1, Math.round(w / chunk));
    const ny = Math.max(1, Math.round(h / chunk));
    const nz = Math.max(1, Math.round(d / chunk));
    const cw = w / nx;
    const ch = h / ny;
    const cd = d / nz;

    const mat = mesh.material as THREE.MeshStandardMaterial;
    const baseColor = mat.color ? mat.color.clone() : new THREE.Color('#ffffff');

    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        for (let k = 0; k < nz; k++) {
          // 見えない内部のキューブは省略して数を抑える
          const inner =
            i > 0 && i < nx - 1 && j > 0 && j < ny - 1 && k > 0 && k < nz - 1;
          if (inner) continue;

          offset
            .set(-w / 2 + (i + 0.5) * cw, -h / 2 + (j + 0.5) * ch, -d / 2 + (k + 0.5) * cd)
            .applyQuaternion(q)
            .add(p);
          pos.push(offset.x, offset.y, offset.z);
          size.push(cw * 0.94, ch * 0.94, cd * 0.94);
          quat.push(q.clone());
          // ほんの少し明暗をばらつかせてブロック感を出す
          colors.push(baseColor.clone().multiplyScalar(0.85 + Math.random() * 0.3));
        }
      }
    }
  });

  if (surfaceMeshes.length > 0) {
    addSurfacePieces(surfaceMeshes, inv, pos, size, quat, colors);
  }

  const count = quat.length;
  let minY = Infinity;
  let maxY = -Infinity;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < count; i++) {
    const y = pos[i * 3 + 1];
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    cx += pos[i * 3];
    cz += pos[i * 3 + 2];
  }
  cx /= Math.max(1, count);
  cz /= Math.max(1, count);
  const spanY = Math.max(0.001, maxY - minY);

  const vel = new Float32Array(count * 3);
  const angVel = new Float32Array(count * 3);
  const delay = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    // 上の方から順に崩れ落ちる
    delay[i] = (1 - (y - minY) / spanY) * 0.6 + Math.random() * 0.2;

    let dx = x - cx;
    let dz = z - cz;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const speed = 0.4 + Math.random() * 1.5;
    vel[i * 3] = dx * speed + (Math.random() - 0.5) * 0.6;
    vel[i * 3 + 1] = 0.3 + Math.random() * 1.8;
    vel[i * 3 + 2] = dz * speed + (Math.random() - 0.5) * 0.6;

    angVel[i * 3] = (Math.random() - 0.5) * 12;
    angVel[i * 3 + 1] = (Math.random() - 0.5) * 12;
    angVel[i * 3 + 2] = (Math.random() - 0.5) * 12;
  }

  return {
    count,
    pos: new Float32Array(pos),
    vel,
    angVel,
    size: new Float32Array(size),
    delay,
    quat,
    colors,
  };
}

interface SurfaceSample {
  x: number;
  y: number;
  z: number;
  color: THREE.Color;
}

/** .glb のメッシュの表面から点を拾い、格子にそろえたキューブ破片を足す */
function addSurfacePieces(
  meshes: THREE.Mesh[],
  inv: THREE.Matrix4,
  pos: number[],
  size: number[],
  quat: THREE.Quaternion[],
  colors: THREE.Color[]
) {
  const rel = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const uv = new THREE.Vector2();
  const samples: SurfaceSample[] = [];
  const box = new THREE.Box3();

  // 表面積の比で点の数を配る
  const areas = meshes.map((m) => meshArea(m));
  const totalArea = areas.reduce((a, b) => a + b, 0) || 1;

  meshes.forEach((mesh, mi) => {
    const n = Math.round((SURFACE_SAMPLES * areas[mi]) / totalArea);
    if (n <= 0) return;
    const sampler = new MeshSurfaceSampler(mesh).build();
    const hasUv = !!mesh.geometry.getAttribute('uv');
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
      | THREE.MeshStandardMaterial
      | undefined;
    const pixels = mat?.map ? readTexturePixels(mat.map) : null;
    const tint = mat?.color ?? new THREE.Color('#ffffff');
    rel.multiplyMatrices(inv, mesh.matrixWorld);

    for (let i = 0; i < n; i++) {
      sampler.sample(p, undefined, undefined, hasUv ? uv : undefined);
      p.applyMatrix4(rel);
      const color =
        pixels && hasUv ? texelColor(pixels, mat!.map!, uv) : new THREE.Color('#ffffff');
      color.multiply(tint);
      samples.push({ x: p.x, y: p.y, z: p.z, color });
      box.expandByPoint(p);
    }
  });
  if (samples.length === 0) return;

  // 大きさに合わせてキューブの一辺を決め、多すぎたら大きくして作り直す
  const dims = box.getSize(new THREE.Vector3());
  let cell = THREE.MathUtils.clamp(Math.max(dims.x, dims.y, dims.z) / 20, 0.1, 0.24);
  let cells = voxelize(samples, cell);
  while (cells.size > MAX_SURFACE_PIECES) {
    cell *= 1.2;
    cells = voxelize(samples, cell);
  }

  cells.forEach((c) => {
    pos.push(c.x / c.n, c.y / c.n, c.z / c.n);
    size.push(cell * 0.94, cell * 0.94, cell * 0.94);
    quat.push(new THREE.Quaternion());
    const color = new THREE.Color(c.r / c.n, c.g / c.n, c.b / c.n);
    // ほんの少し明暗をばらつかせてブロック感を出す
    colors.push(color.multiplyScalar(0.88 + Math.random() * 0.24));
  });
}

interface Cell {
  n: number;
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
}

/** 点を一辺 cell の格子に振り分け、マスごとに位置と色を平均する */
function voxelize(samples: SurfaceSample[], cell: number): Map<string, Cell> {
  const cells = new Map<string, Cell>();
  for (const s of samples) {
    const ix = Math.floor(s.x / cell);
    const iy = Math.floor(s.y / cell);
    const iz = Math.floor(s.z / cell);
    const key = `${ix},${iy},${iz}`;
    let c = cells.get(key);
    if (!c) {
      // 位置はマスの中心にそろえる（色だけ平均する）
      c = { n: 0, x: 0, y: 0, z: 0, r: 0, g: 0, b: 0 };
      cells.set(key, c);
    }
    c.n++;
    c.x += (ix + 0.5) * cell;
    c.y += (iy + 0.5) * cell;
    c.z += (iz + 0.5) * cell;
    c.r += s.color.r;
    c.g += s.color.g;
    c.b += s.color.b;
  }
  return cells;
}

/** メッシュの表面積（ワールド座標の大きさで） */
function meshArea(mesh: THREE.Mesh): number {
  const geo = mesh.geometry;
  const posAttr = geo.getAttribute('position');
  const index = geo.index;
  const tri = new THREE.Triangle();
  const s = new THREE.Vector3();
  mesh.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
  const faces = index ? index.count / 3 : posAttr.count / 3;
  let area = 0;
  for (let f = 0; f < faces; f++) {
    const a = index ? index.getX(f * 3) : f * 3;
    const b = index ? index.getX(f * 3 + 1) : f * 3 + 1;
    const c = index ? index.getX(f * 3 + 2) : f * 3 + 2;
    tri.a.fromBufferAttribute(posAttr, a);
    tri.b.fromBufferAttribute(posAttr, b);
    tri.c.fromBufferAttribute(posAttr, c);
    area += tri.getArea();
  }
  return area * Math.abs(s.x * s.y * s.z) ** (2 / 3);
}

interface TexturePixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** テクスチャの色の読み取りは重いので、縮小した画素をテクスチャごとに覚えておく */
const texturePixelCache = new WeakMap<THREE.Texture, TexturePixels | null>();
const TEXTURE_READ_SIZE = 256;

function readTexturePixels(texture: THREE.Texture): TexturePixels | null {
  if (texturePixelCache.has(texture)) return texturePixelCache.get(texture)!;
  let result: TexturePixels | null = null;
  try {
    const image = texture.image as CanvasImageSource & { width: number; height: number };
    if (image && image.width && image.height) {
      const scale = Math.min(1, TEXTURE_READ_SIZE / Math.max(image.width, image.height));
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(image, 0, 0, width, height);
        result = { data: ctx.getImageData(0, 0, width, height).data, width, height };
      }
    }
  } catch {
    // 読めないテクスチャ（別オリジンなど）は白で代用する
    result = null;
  }
  texturePixelCache.set(texture, result);
  return result;
}

const _uv = new THREE.Vector2();

/** uv の位置の色（three の作業用の色空間に変換して返す） */
function texelColor(px: TexturePixels, texture: THREE.Texture, uv: THREE.Vector2): THREE.Color {
  _uv.copy(uv);
  texture.transformUv(_uv);
  const x = Math.min(px.width - 1, Math.max(0, Math.floor(_uv.x * px.width)));
  const y = Math.min(px.height - 1, Math.max(0, Math.floor(_uv.y * px.height)));
  const i = (y * px.width + x) * 4;
  return new THREE.Color().setRGB(
    px.data[i] / 255,
    px.data[i + 1] / 255,
    px.data[i + 2] / 255,
    texture.colorSpace === THREE.SRGBColorSpace ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace
  );
}

/** 破片を InstancedMesh で一括描画し、重力で崩れ落ちて床で跳ねて消える */
export function VoxelCrumble({ data }: { data: CrumbleData }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const startRef = useRef<number | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpEuler = useMemo(() => new THREE.Euler(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < data.count; i++) {
      dummy.position.set(data.pos[i * 3], data.pos[i * 3 + 1], data.pos[i * 3 + 2]);
      dummy.quaternion.copy(data.quat[i]);
      dummy.scale.set(data.size[i * 3], data.size[i * 3 + 1], data.size[i * 3 + 2]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, data.colors[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // instanceColor を後から足したのでシェーダを作り直させる
    (mesh.material as THREE.Material).needsUpdate = true;
    startRef.current = null;
  }, [data, dummy]);

  useFrame((state, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const now = state.clock.elapsedTime;
    if (startRef.current === null) startRef.current = now;
    const elapsed = now - startRef.current;
    const dt = Math.min(delta, 1 / 30);
    const { pos, vel, angVel, size, delay, quat } = data;

    for (let i = 0; i < data.count; i++) {
      const i3 = i * 3;
      const age = elapsed - delay[i];
      let scale = 1;
      let jx = 0;
      let jz = 0;

      if (age <= 0) {
        // 崩れる直前はカタカタ震える
        jx = Math.sin(now * 60 + i) * 0.015;
        jz = Math.cos(now * 53 + i) * 0.015;
      } else {
        vel[i3 + 1] -= GRAVITY * dt;
        pos[i3] += vel[i3] * dt;
        pos[i3 + 1] += vel[i3 + 1] * dt;
        pos[i3 + 2] += vel[i3 + 2] * dt;

        const half = size[i3 + 1] * 0.5;
        if (pos[i3 + 1] < half) {
          pos[i3 + 1] = half;
          if (vel[i3 + 1] < 0) vel[i3 + 1] = -vel[i3 + 1] * 0.3;
          vel[i3] *= 0.7;
          vel[i3 + 2] *= 0.7;
          angVel[i3] *= 0.7;
          angVel[i3 + 1] *= 0.7;
          angVel[i3 + 2] *= 0.7;
        }

        tmpEuler.set(angVel[i3] * dt, angVel[i3 + 1] * dt, angVel[i3 + 2] * dt);
        tmpQuat.setFromEuler(tmpEuler);
        quat[i].multiply(tmpQuat);

        if (age > PIECE_LIFE) {
          scale = Math.max(0, 1 - (age - PIECE_LIFE) / PIECE_FADE);
        }
      }

      dummy.position.set(pos[i3] + jx, pos[i3 + 1], pos[i3 + 2] + jz);
      dummy.quaternion.copy(quat[i]);
      dummy.scale.set(size[i3] * scale, size[i3 + 1] * scale, size[i3 + 2] * scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, data.count]}
      castShadow
      frustumCulled={false}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.55} />
    </instancedMesh>
  );
}

function easeOutBack(x: number) {
  const c1 = 2.2;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

const SPARKLE_COUNT = 12;

/** 子要素（ゆるキャラ）をポンッと弾むように登場させ、光の粒を散らす */
export function ChibiPopIn({
  children,
  scale = 1.35,
  sparkleColor = '#fde047',
}: {
  children: React.ReactNode;
  scale?: number;
  sparkleColor?: string;
}) {
  const popRef = useRef<THREE.Group>(null);
  const sparkleRefs = useRef<(THREE.Mesh | null)[]>([]);
  const ringRef = useRef<THREE.Mesh>(null);
  const startRef = useRef<number | null>(null);

  const sparkleDirs = useMemo(
    () =>
      Array.from({ length: SPARKLE_COUNT }, (_, i) => {
        const a = (i / SPARKLE_COUNT) * Math.PI * 2;
        return new THREE.Vector3(Math.cos(a), 0.6 + Math.random() * 0.9, Math.sin(a));
      }),
    []
  );

  useFrame((state) => {
    const now = state.clock.elapsedTime;
    if (startRef.current === null) startRef.current = now;
    const age = now - startRef.current;

    if (popRef.current) {
      const k = Math.min(1, age / 0.55);
      const sc = Math.max(0.001, easeOutBack(k)) * scale;
      popRef.current.scale.setScalar(sc);
    }

    const sp = Math.min(1, age / 0.9);
    sparkleRefs.current.forEach((m, i) => {
      if (!m) return;
      const dir = sparkleDirs[i];
      const dist = sp * 2.2;
      m.position.set(dir.x * dist, 1.0 + dir.y * sp * 1.6 - sp * sp * 0.8, dir.z * dist);
      m.scale.setScalar(Math.max(0, 1 - sp));
      m.rotation.y = age * 8;
    });

    if (ringRef.current) {
      const rk = Math.min(1, age / 0.6);
      ringRef.current.scale.setScalar(0.3 + rk * 3);
      (ringRef.current.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - rk);
    }
  });

  return (
    <group>
      <group ref={popRef} position={[0, 0.1, 0]} scale={0.001}>
        {children}
      </group>

      {/* 足元に広がる光のリング */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[0.55, 0.75, 32]} />
        <meshBasicMaterial color={sparkleColor} transparent opacity={0.8} side={THREE.DoubleSide} />
      </mesh>

      {/* はじける光の粒 */}
      {sparkleDirs.map((_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            sparkleRefs.current[i] = m;
          }}
        >
          <octahedronGeometry args={[0.13, 0]} />
          <meshStandardMaterial color={sparkleColor} emissive={sparkleColor} emissiveIntensity={0.9} />
        </mesh>
      ))}
    </group>
  );
}
