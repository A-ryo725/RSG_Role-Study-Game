'use client';

import React, { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { BossStyle } from '@/types';
import { BOSS_MODELS, CHIBI_MODELS, GlbModelSpec } from './bossModels';
import { FittedGlb } from './GlbModel';

// ==========================================
// 図鑑用：ボス／ゆるキャラの .glb を1体だけ表示する小さな3Dビュー
// ゆっくり自動で回り、interactive のときはドラッグで向きを変えられる
// ==========================================

export function DexModelViewer({
  style,
  form,
  silhouette = false,
  interactive = false,
}: {
  style: BossStyle;
  form: 'boss' | 'chibi';
  /** 未討伐：黒いシルエットで表示する */
  silhouette?: boolean;
  /** ドラッグで回せるようにする（一覧カードではクリックを邪魔しないよう false） */
  interactive?: boolean;
}) {
  // 回転の中心がずれないよう、バトル用の前後ずらし・浮かせは使わない
  const spec: GlbModelSpec | undefined = useMemo(() => {
    const base = form === 'boss' ? BOSS_MODELS[style] : CHIBI_MODELS[style];
    return base ? { ...base, lift: 0, offsetZ: 0 } : undefined;
  }, [style, form]);

  if (!spec) return null;

  // モデルの高さから、全身がちょうど収まるカメラ位置を決める
  const h = spec.height;
  const isBoss = form === 'boss';
  const target: [number, number, number] = [0, h * 0.48, 0];

  return (
    <Canvas
      dpr={[1, 1.5]}
      gl={{ alpha: true, antialias: true }}
      style={{ background: 'transparent' }}
      camera={{ position: [0, h * 0.75, h * 2.35], fov: 35 }}
    >
      <hemisphereLight args={['#fff7ed', '#3f2412', isBoss ? 1.5 : 0.9]} />
      <ambientLight intensity={isBoss ? 1.2 : 0.6} />
      <directionalLight position={[3, 5, 4]} intensity={isBoss ? 2.4 : 1.4} />
      {/* ボスは暗い色が多いので、正面と左からも照らす */}
      {isBoss && <directionalLight position={[0, 2, 6]} intensity={1.6} />}
      {isBoss && <directionalLight position={[-4, 3, 2]} intensity={1.0} />}
      <directionalLight position={[-3, 2, -3]} intensity={isBoss ? 1.0 : 0.5} color="#fde68a" />

      <FittedGlb spec={spec} castShadow={false} silhouette={silhouette} />

      <OrbitControls
        target={target}
        autoRotate
        autoRotateSpeed={1.6}
        enableRotate={interactive}
        enableZoom={false}
        enablePan={false}
        // 上下は少しだけ（真上・真下から見えないように）
        minPolarAngle={Math.PI * 0.3}
        maxPolarAngle={Math.PI * 0.55}
      />
    </Canvas>
  );
}
