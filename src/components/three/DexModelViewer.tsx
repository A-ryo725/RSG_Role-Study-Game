'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { BossStyle } from '@/types';
import { BOSS_MODELS, CHIBI_MODELS, GlbModelSpec } from './bossModels';
import { FittedGlb } from './GlbModel';

// ==========================================
// 図鑑用：ボス／ゆるキャラの .glb を1体だけ表示する小さな3Dビュー
// ゆっくり自動で回り、interactive のときはドラッグで向きを変えられる
// ==========================================

function DexCameraSync({
  position,
  target,
  controlsRef,
}: {
  position: [number, number, number];
  target: [number, number, number];
  controlsRef: React.RefObject<React.ComponentRef<typeof OrbitControls> | null>;
}) {
  const camera = useThree((s) => s.camera);
  const [px, py, pz] = position;
  const [tx, ty, tz] = target;

  useEffect(() => {
    camera.position.set(px, py, pz);
    camera.lookAt(tx, ty, tz);
    if (controlsRef.current) {
      controlsRef.current.target.set(tx, ty, tz);
      controlsRef.current.update();
    }
  }, [camera, controlsRef, px, py, pz, tx, ty, tz]);

  return null;
}

function DexGoldenCrown({ y, scale }: { y: number; scale: number }) {
  const crownRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (!crownRef.current) return;
    crownRef.current.rotation.y += delta * 0.55;
    crownRef.current.position.y =
      y + Math.sin(state.clock.elapsedTime * 2.8) * 0.025;
  });

  return (
    <group ref={crownRef} position={[0, y, 0]} scale={scale}>
      {/* 金色のベースリング */}
      <mesh>
        <cylinderGeometry args={[0.31, 0.27, 0.14, 16]} />
        <meshStandardMaterial
          color="#facc15"
          metalness={0.78}
          roughness={0.2}
          emissive="#f59e0b"
          emissiveIntensity={0.28}
        />
      </mesh>
      {/* 下部の細い縁取りリング */}
      <mesh position={[0, -0.065, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.275, 0.025, 8, 20]} />
        <meshStandardMaterial
          color="#fef08a"
          metalness={0.82}
          roughness={0.18}
        />
      </mesh>

      {/* 王冠の5本の尖り＋先端の金玉 */}
      {[0, 1, 2, 3, 4].map((idx) => {
        const angle = (idx * Math.PI * 2) / 5;
        const r = 0.26;
        const x = Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        return (
          <group key={idx} position={[x, 0.15, z]}>
            <mesh>
              <coneGeometry args={[0.075, 0.22, 4]} />
              <meshStandardMaterial
                color="#facc15"
                metalness={0.78}
                roughness={0.2}
                emissive="#f59e0b"
                emissiveIntensity={0.3}
              />
            </mesh>
            <mesh position={[0, 0.125, 0]}>
              <sphereGeometry args={[0.038, 8, 8]} />
              <meshStandardMaterial
                color="#fef9c3"
                metalness={0.85}
                roughness={0.15}
                emissive="#fde047"
                emissiveIntensity={0.4}
              />
            </mesh>
          </group>
        );
      })}

      {/* 赤いルビー宝石アクセント（3方向） */}
      {[0, 1, 2].map((idx) => {
        const angle = (idx * Math.PI * 2) / 3 + Math.PI / 2;
        return (
          <mesh
            key={idx}
            position={[Math.cos(angle) * 0.305, 0, Math.sin(angle) * 0.305]}
          >
            <octahedronGeometry args={[0.055, 0]} />
            <meshStandardMaterial
              color="#ef4444"
              emissive="#dc2626"
              emissiveIntensity={0.65}
              roughness={0.2}
            />
          </mesh>
        );
      })}
    </group>
  );
}

export const DexModelViewer = React.memo(function DexModelViewer({
  style,
  form,
  silhouette = false,
  interactive = false,
  crowned = false,
  paused = false,
}: {
  style: BossStyle;
  form: 'boss' | 'chibi';
  /** 未討伐：黒いシルエットで表示する */
  silhouette?: boolean;
  /** ドラッグで回せるようにする（一覧カードではクリックを邪魔しないよう false） */
  interactive?: boolean;
  /** なつき度MAX（Lv.5）のゆるキャラに黄金の王冠を装着して表示する */
  crowned?: boolean;
  /** 詳細モーダル表示中など背面にある間は描画ループを止める */
  paused?: boolean;
}) {
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  // 回転の中心がずれないよう、バトル用の前後ずらし・浮かせは使わない
  const spec: GlbModelSpec | undefined = useMemo(() => {
    const base = form === 'boss' ? BOSS_MODELS[style] : CHIBI_MODELS[style];
    return base ? { ...base, lift: 0, offsetZ: 0 } : undefined;
  }, [style, form]);

  if (!spec) return null;

  // モデルの高さから、全身がちょうど収まるカメラ位置を決める
  const h = spec.height;
  const isBoss = form === 'boss';
  const showCrown = !isBoss && crowned && !silhouette;
  const target: [number, number, number] = [0, h * (showCrown ? 0.56 : 0.48), 0];
  const cameraPos: [number, number, number] = [
    0,
    h * (showCrown ? 0.82 : 0.75),
    h * (showCrown ? 2.6 : 2.35),
  ];

  return (
    <Canvas
      frameloop={paused ? 'demand' : 'always'}
      dpr={[1, 1.25]}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      style={{ background: 'transparent' }}
      camera={{
        position: cameraPos,
        fov: 35,
      }}
    >
      <DexCameraSync position={cameraPos} target={target} controlsRef={controlsRef} />
      <hemisphereLight args={['#fff7ed', '#3f2412', isBoss ? 1.5 : 0.9]} />
      <ambientLight intensity={isBoss ? 1.2 : 0.6} />
      <directionalLight position={[3, 5, 4]} intensity={isBoss ? 2.4 : 1.4} />
      {/* ボスは暗い色が多いので、正面と左からも照らす */}
      {isBoss && <directionalLight position={[0, 2, 6]} intensity={1.6} />}
      {isBoss && <directionalLight position={[-4, 3, 2]} intensity={1.0} />}
      <directionalLight position={[-3, 2, -3]} intensity={isBoss ? 1.0 : 0.5} color="#fde68a" />

      <FittedGlb spec={spec} castShadow={false} silhouette={silhouette} cloneMaterials={false} />
      {showCrown && <DexGoldenCrown y={h * 1.04} scale={h * 0.62} />}

      <OrbitControls
        ref={controlsRef}
        target={target}
        autoRotate={!paused}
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
});
