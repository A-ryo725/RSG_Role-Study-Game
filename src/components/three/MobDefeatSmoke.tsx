'use client';

import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/** 雑魚撃破の白い煙の演出値（1演出2秒以内） */
const SMOKE_PUFF_COUNT = 12;
const SMOKE_DURATION_MS = 900;
const SMOKE_SPREAD = 1.3; // 外へ広がる最大距離
const SMOKE_RISE = 1.1; // 上昇量
const SMOKE_START_SCALE = 0.2;
const SMOKE_END_SCALE = 0.75;
const SMOKE_START_OPACITY = 0.8;
const SMOKE_BASE_Y = 0.8;

export function MobDefeatSmoke({ active }: { active: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const startRef = useRef<number | null>(null);
  const puffs = useMemo(
    () =>
      Array.from({ length: SMOKE_PUFF_COUNT }).map((_, i) => ({
        angle: (i / SMOKE_PUFF_COUNT) * Math.PI * 2 + (i % 2) * 0.3,
        spread: SMOKE_SPREAD * (0.6 + (i % 3) * 0.2),
        rise: SMOKE_RISE * (0.7 + (i % 4) * 0.15),
      })),
    []
  );

  useFrame((state) => {
    const g = groupRef.current;
    if (!g) return;
    if (!active) {
      startRef.current = null;
      g.visible = false;
      return;
    }
    const t = state.clock.elapsedTime;
    if (startRef.current === null) startRef.current = t;
    const k = Math.min(1, ((t - startRef.current) * 1000) / SMOKE_DURATION_MS);
    g.visible = k < 1;
    const eased = 1 - (1 - k) * (1 - k);
    g.children.forEach((child, idx) => {
      const p = puffs[idx];
      const mesh = child as THREE.Mesh;
      mesh.position.set(
        Math.cos(p.angle) * p.spread * eased,
        SMOKE_BASE_Y + p.rise * eased,
        Math.sin(p.angle) * p.spread * eased
      );
      mesh.scale.setScalar(THREE.MathUtils.lerp(SMOKE_START_SCALE, SMOKE_END_SCALE, eased));
      (mesh.material as THREE.MeshBasicMaterial).opacity = SMOKE_START_OPACITY * (1 - k);
    });
  });

  return (
    <group ref={groupRef} visible={false}>
      {puffs.map((_, idx) => (
        <mesh key={idx}>
          <sphereGeometry args={[1, 10, 10]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={SMOKE_START_OPACITY} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}
