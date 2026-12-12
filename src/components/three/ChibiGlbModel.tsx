'use client';

import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { BossStyle } from '@/types';

// ボス撃破後に登場するゆるキャラの 3D モデル（.glb）。
// ここに無い種類は ProceduralChibiMonster（Three.js 製のローポリ）で表示する。
// height はプロシージャル版ちびと同じくらいの背丈（足元 y=0 → 頭の上端）。
// スライムは横に広いので、画面からはみ出さないよう少し低めにする。
const CHIBI_GLBS: Partial<Record<BossStyle, { url: string; height: number }>> = {
  dragon: { url: '/models/chibi_dragon.glb', height: 1.55 },
  slime: { url: '/models/chibi_slime.glb', height: 1.3 },
};

export function getChibiGlb(style: BossStyle) {
  return CHIBI_GLBS[style];
}

/** 撃破演出の前に読み込みを始めておく（登場時に待たせない） */
export function preloadChibiGlb(style: BossStyle) {
  const glb = CHIBI_GLBS[style];
  if (glb) useGLTF.preload(glb.url);
}

/** GLB のゆるキャラ。足元を y=0 に揃え、喜んでぴょんぴょん跳ねながら回る */
export function ChibiGlbModel({ url, height }: { url: string; height: number }) {
  const { scene } = useGLTF(url);
  const groupRef = useRef<THREE.Group>(null);

  // 元モデルを汚さないよう複製し、背丈を揃えて足元・中心を原点に合わせる
  const model = useMemo(() => {
    const root = scene.clone(true);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = true;
    });
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const s = size.y > 0 ? height / size.y : 1;
    root.scale.multiplyScalar(s);
    const center = box.getCenter(new THREE.Vector3());
    root.position.set(-center.x * s, -box.min.y * s, -center.z * s);
    const wrapper = new THREE.Group();
    wrapper.add(root);
    return wrapper;
  }, [scene, height]);

  useFrame((state, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const t = state.clock.elapsedTime;
    g.position.y = Math.abs(Math.sin(t * 4.5)) * 0.72;
    g.rotation.y += delta * 4.5;
  });

  return (
    <group ref={groupRef}>
      <primitive object={model} />
    </group>
  );
}
