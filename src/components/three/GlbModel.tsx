'use client';

import React, { Component, Suspense, useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { GlbModelSpec } from './bossModels';

// ==========================================
// .glb モデルを「足元が床・中心が原点・指定の高さ」にそろえて表示する
// ==========================================

// シルエット表示（図鑑の未討伐）で全メッシュに使う黒いマテリアル
const SILHOUETTE_MATERIAL = new THREE.MeshBasicMaterial({ color: '#000000' });

function FittedGlbInner({
  spec,
  castShadow,
  silhouette,
}: {
  spec: GlbModelSpec;
  castShadow: boolean;
  silhouette: boolean;
}) {
  const gltf = useGLTF(spec.url);

  const object = useMemo(() => {
    const root = gltf.scene.clone(true);
    // 発光色を個別に変える（被弾の白光りなど）ので、マテリアルはインスタンスごとに複製する
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = silhouette
        ? SILHOUETTE_MATERIAL
        : Array.isArray(mesh.material)
          ? mesh.material.map((m) => m.clone())
          : mesh.material.clone();
      mesh.castShadow = castShadow;
    });

    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -box.min.y, -center.z);

    const wrapper = new THREE.Group();
    wrapper.add(root);
    const base = spec.fitBy === 'width' ? Math.max(size.x, size.z) : size.y;
    const scale = spec.height / Math.max(base, 1e-6);
    wrapper.scale.set(scale, scale * (spec.scaleY ?? 1), scale);
    wrapper.rotation.y = spec.modelRotationY ?? 0;
    wrapper.position.set(spec.offsetX ?? 0, spec.lift, spec.offsetZ ?? 0);
    return wrapper;
  }, [gltf, spec, castShadow, silhouette]);

  useEffect(
    () => () => {
      object.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        // 共有のシルエット用マテリアルは捨てない
        mats.forEach((m) => m !== SILHOUETTE_MATERIAL && m.dispose());
      });
    },
    [object]
  );

  return <primitive object={object} />;
}

/** 読み込みに失敗したら fallback を表示する */
class GlbErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn('3Dモデルの読み込みに失敗したので簡易モデルを表示します', error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * .glb を表示する。読み込み中は何も出さず、失敗したら fallback（簡易モデル）を出す。
 */
export function FittedGlb({
  spec,
  fallback = null,
  castShadow = true,
  silhouette = false,
}: {
  spec: GlbModelSpec;
  fallback?: React.ReactNode;
  /** 影を落とすか（ステージの置物は重くなるので落とさない） */
  castShadow?: boolean;
  /** 真っ黒なシルエットで表示する（図鑑の未討伐） */
  silhouette?: boolean;
}) {
  return (
    // モデルが変わったら読み込み失敗の状態もリセットする
    <GlbErrorBoundary key={spec.url} fallback={fallback}>
      <Suspense fallback={null}>
        <FittedGlbInner spec={spec} castShadow={castShadow} silhouette={silhouette} />
      </Suspense>
    </GlbErrorBoundary>
  );
}

/** 先に読み込んでおく（雑魚戦のあいだにボスを読み込み終えるため） */
export function preloadGlb(spec: GlbModelSpec) {
  useGLTF.preload(spec.url);
}
