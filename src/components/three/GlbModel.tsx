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

// gltf.scene ごとのバウンディングボックス計算結果をキャッシュ（同じ .glb を複数置く際の全頂点走査を省く）
interface SceneBounds {
  size: THREE.Vector3;
  center: THREE.Vector3;
  minY: number;
}
const sceneBoundsCache = new WeakMap<THREE.Object3D, SceneBounds>();

function getSceneBounds(scene: THREE.Object3D): SceneBounds {
  const cached = sceneBoundsCache.get(scene);
  if (cached) return cached;
  const box = new THREE.Box3().setFromObject(scene);
  const bounds: SceneBounds = {
    size: box.getSize(new THREE.Vector3()),
    center: box.getCenter(new THREE.Vector3()),
    minY: box.min.y,
  };
  sceneBoundsCache.set(scene, bounds);
  return bounds;
}

function FittedGlbInner({
  spec,
  castShadow,
  silhouette,
  cloneMaterials,
}: {
  spec: GlbModelSpec;
  castShadow: boolean;
  silhouette: boolean;
  cloneMaterials: boolean;
}) {
  const gltf = useGLTF(spec.url);

  const object = useMemo(() => {
    const root = gltf.scene.clone(true);
    // 発光色や透明度を個別に変えるモデルだけマテリアルを複製し、静的な小物は共有してシェーダー再コンパイルを防ぐ
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (silhouette) {
        mesh.material = SILHOUETTE_MATERIAL;
      } else if (cloneMaterials) {
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map((m) => m.clone())
          : mesh.material.clone();
      }
      mesh.castShadow = castShadow;
    });

    const { size, center, minY } = getSceneBounds(gltf.scene);
    root.position.set(-center.x, -minY, -center.z);

    const wrapper = new THREE.Group();
    wrapper.add(root);
    const base = spec.fitBy === 'width' ? Math.max(size.x, size.z) : size.y;
    const scale = spec.height / Math.max(base, 1e-6);
    wrapper.scale.set(scale, scale * (spec.scaleY ?? 1), scale);
    wrapper.rotation.y = spec.modelRotationY ?? 0;
    wrapper.position.set(spec.offsetX ?? 0, spec.lift, spec.offsetZ ?? 0);
    return wrapper;
  }, [gltf, spec, castShadow, silhouette, cloneMaterials]);

  useEffect(
    () => () => {
      if (!cloneMaterials || silhouette) return;
      object.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        // 共有のシルエット用マテリアルは捨てない
        mats.forEach((m) => m !== SILHOUETTE_MATERIAL && m.dispose());
      });
    },
    [object, cloneMaterials, silhouette]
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
  cloneMaterials = true,
}: {
  spec: GlbModelSpec;
  fallback?: React.ReactNode;
  /** 影を落とすか（ステージの置物は重くなるので落とさない） */
  castShadow?: boolean;
  /** 真っ黒なシルエットで表示する（図鑑の未討伐） */
  silhouette?: boolean;
  /** インスタンスごとにマテリアルを複製するか（色・透明度を変えない静的な置物は false で共有） */
  cloneMaterials?: boolean;
}) {
  return (
    // モデルが変わったら読み込み失敗の状態もリセットする
    <GlbErrorBoundary key={spec.url} fallback={fallback}>
      <Suspense fallback={null}>
        <FittedGlbInner
          spec={spec}
          castShadow={castShadow}
          silhouette={silhouette}
          cloneMaterials={cloneMaterials}
        />
      </Suspense>
    </GlbErrorBoundary>
  );
}

/** 先に読み込んでおく（雑魚戦のあいだにボスを読み込み終えるため） */
export function preloadGlb(spec: GlbModelSpec) {
  useGLTF.preload(spec.url);
}
