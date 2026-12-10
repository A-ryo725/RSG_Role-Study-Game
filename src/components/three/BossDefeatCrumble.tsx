'use client';

import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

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

/**
 * root 配下の BoxGeometry メッシュを小さなキューブ群に分割し、
 * frame 座標系での破片データを作る（呼び出し時点の見た目そのままの位置・回転）。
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

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry as THREE.BoxGeometry;
    if (geo.type !== 'BoxGeometry') return;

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
