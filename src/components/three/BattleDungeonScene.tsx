'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BattleMotion, BossStyle } from '@/types';
import { MOB_DEFEAT_VANISH_MS, ProceduralMobEnemy, ProceduralVoxelBoss } from './GlbOrFallback';
import { BATTLE_CAMERA, BATTLE_CAMERA_FOV } from './battleCamera';
import { BOSS_MODELS, CHIBI_MODELS, GlbModelSpec, MOB_MODELS } from './bossModels';
import { preloadGlb } from './GlbModel';

/** 敵の足元の暗い影（円）の濃さ */
const FOOT_SHADOW_OPACITY = 0.65;

/**
 * 敵の足元の暗い影。雑魚を倒したら本体と同じ時間で薄くして消す。
 * 次の雑魚（motion が idle に戻る）やボスでは元の濃さで出す。
 */
function EnemyFootShadow({ fading }: { fading: boolean }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const startRef = useRef<number | null>(null);

  useFrame((state) => {
    const mesh = meshRef.current;
    const mat = matRef.current;
    if (!mesh || !mat) return;
    if (!fading) {
      startRef.current = null;
      mat.opacity = FOOT_SHADOW_OPACITY;
      mesh.visible = true;
      return;
    }
    const t = state.clock.elapsedTime;
    if (startRef.current === null) startRef.current = t;
    const k = Math.min(1, ((t - startRef.current) * 1000) / MOB_DEFEAT_VANISH_MS);
    mat.opacity = FOOT_SHADOW_OPACITY * (1 - k);
    mesh.visible = k < 1;
  });

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
      <circleGeometry args={[1.5, 28]} />
      <meshBasicMaterial
        ref={matRef}
        color="#090b14"
        transparent
        opacity={FOOT_SHADOW_OPACITY}
      />
    </mesh>
  );
}

/** 雑魚↔ボスでカメラが移るときの速さ（大きいほど速い。約0.5秒でほぼ着く） */
const CAMERA_EASE_PER_SEC = 7;

/**
 * 敵の中心の高さを見るカメラ（雑魚・ボスで位置が違う）。
 * 最初のフレームはその場で合わせ、敵が入れ替わったときはなめらかに移す。
 */
function BattleCameraRig({ stage }: { stage: 'mob' | 'boss' }) {
  const camera = useThree((s) => s.camera);
  const lookAtRef = useRef<THREE.Vector3 | null>(null);
  const goalPos = useMemo(() => new THREE.Vector3(), []);
  const goalLook = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const pose = BATTLE_CAMERA[stage];
    goalPos.set(...pose.position);
    goalLook.set(...pose.target);
    if (!lookAtRef.current) {
      lookAtRef.current = goalLook.clone();
      camera.position.copy(goalPos);
    } else {
      const k = 1 - Math.exp(-delta * CAMERA_EASE_PER_SEC);
      camera.position.lerp(goalPos, k);
      lookAtRef.current.lerp(goalLook, k);
    }
    camera.lookAt(lookAtRef.current);
  });

  return null;
}

function HitMagicCubes({ active }: { active: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const cubes = useMemo(
    () =>
      Array.from({ length: 12 }).map((_, i) => ({
        angle: (i / 12) * Math.PI * 2,
        speed: 1.5 + (i % 3) * 0.7,
        yBase: 0.6 + (i % 4) * 0.45,
      })),
    []
  );

  useFrame((state) => {
    const g = groupRef.current;
    if (!g) return;
    if (!active) {
      g.visible = false;
      return;
    }
    g.visible = true;
    const t = state.clock.elapsedTime;
    g.rotation.y = t * 5;
    g.children.forEach((child, idx) => {
      const c = cubes[idx];
      const radius = 1.15 + Math.sin(t * 14 + idx) * 0.55;
      child.position.set(
        Math.cos(c.angle + t * c.speed) * radius,
        c.yBase + Math.sin(t * 12 + idx) * 0.3,
        Math.sin(c.angle + t * c.speed) * radius
      );
      child.rotation.x += 0.12;
      child.rotation.z += 0.12;
    });
  });

  return (
    <group ref={groupRef}>
      {cubes.map((_, idx) => (
        <mesh key={idx}>
          <boxGeometry args={[0.24, 0.24, 0.24]} />
          <meshStandardMaterial
            color={idx % 2 === 0 ? '#38bdf8' : '#fef08a'}
            emissive="#38bdf8"
            emissiveIntensity={0.8}
          />
        </mesh>
      ))}
    </group>
  );
}

function AttackFireCubes({ active }: { active: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const cubes = useMemo(
    () =>
      Array.from({ length: 10 }).map((_, i) => ({
        x: (i - 4.5) * 0.35,
        y: 0.7 + (i % 3) * 0.35,
        offset: i * 0.4,
      })),
    []
  );

  useFrame((state) => {
    const g = groupRef.current;
    if (!g) return;
    if (!active) {
      g.visible = false;
      return;
    }
    g.visible = true;
    const t = state.clock.elapsedTime;
    g.children.forEach((child, idx) => {
      const c = cubes[idx];
      const z = ((t * 9 + c.offset) % 3.5) + 0.4;
      child.position.set(c.x, c.y, z);
      child.rotation.y += 0.14;
    });
  });

  return (
    <group ref={groupRef}>
      {cubes.map((_, idx) => (
        <mesh key={idx}>
          <boxGeometry args={[0.26, 0.26, 0.26]} />
          <meshStandardMaterial
            color={idx % 2 === 0 ? '#ef4444' : '#f97316'}
            emissive="#ef4444"
            emissiveIntensity={0.85}
          />
        </mesh>
      ))}
    </group>
  );
}

function DungeonPillarsAndFloor() {
  const torchMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    torchMatRefs.current.forEach((mat, idx) => {
      if (mat) {
        mat.emissiveIntensity = 0.75 + Math.sin(t * 10 + idx * 1.7) * 0.25;
      }
    });
  });

  const pillars: [number, number, number][] = [
    [-3.6, 1.8, -1.2],
    [3.6, 1.8, -1.2],
    [-4.1, 1.8, 1.6],
    [4.1, 1.8, 1.6],
  ];

  // 99個のメッシュを1枚のチェック柄テクスチャ床に統合（Draw Call削減）
  const floorTexture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1c2033';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#262b42';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillRect(32, 32, 32, 32);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.repeat.set(6, 5);
    return tex;
  }, []);

  useEffect(() => {
    return () => {
      floorTexture?.dispose();
    };
  }, [floorTexture]);

  return (
    <group>
      {/* 統合済み床プレート */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, 0, 0]}>
        <planeGeometry args={[12, 10]} />
        <meshStandardMaterial
          map={floorTexture ?? undefined}
          color={floorTexture ? '#ffffff' : '#21263b'}
          roughness={0.85}
        />
      </mesh>

      {/* 石柱 + 松明 */}
      {pillars.map(([x, y, z], idx) => {
        const inward = x < 0 ? 0.52 : -0.52;
        return (
          <group key={idx} position={[x, y, z]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.85, 3.8, 0.85]} />
              <meshStandardMaterial color="#383e56" roughness={0.9} />
            </mesh>
            {/* 台座 */}
            <mesh position={[0, -1.7, 0]}>
              <boxGeometry args={[1.05, 0.4, 1.05]} />
              <meshStandardMaterial color="#2a2f45" roughness={0.9} />
            </mesh>
            {/* 松明柄 */}
            <mesh position={[inward, 0.25, 0.1]}>
              <boxGeometry args={[0.14, 0.48, 0.14]} />
              <meshStandardMaterial color="#78350f" />
            </mesh>
            {/* 松明炎 */}
            <mesh position={[inward, 0.62, 0.1]}>
              <boxGeometry args={[0.24, 0.3, 0.24]} />
              <meshStandardMaterial
                ref={(el) => {
                  torchMatRefs.current[idx] = el;
                }}
                color="#fb923c"
                emissive="#f59e0b"
                emissiveIntensity={0.85}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

export const BattleDungeonScene = React.memo(function BattleDungeonScene({
  stage,
  enemyKey,
  bossStyle,
  bossColor,
  accentColor,
  mobColor,
  mobAccentColor,
  motion,
  mobModel,
}: {
  stage: 'mob' | 'boss';
  // 敵が入れ替わるたびに変わるキー（雑魚を作り直す）
  enemyKey: string;
  bossStyle: BossStyle;
  bossColor: string;
  accentColor: string;
  mobColor?: string;
  mobAccentColor?: string;
  motion: BattleMotion;
  /** 雑魚のモデル（pickMobModel で階ごとに選ぶ）。ないときは簡易モデル */
  mobModel?: GlbModelSpec;
}) {
  // 雑魚はすぐ出るので最初にまとめて読み込む
  useEffect(() => {
    MOB_MODELS.forEach(preloadGlb);
  }, []);

  // ボスとゆるキャラのモデルは雑魚戦のあいだに読み込んでおく
  useEffect(() => {
    preloadGlb(BOSS_MODELS[bossStyle]);
    const chibi = CHIBI_MODELS[bossStyle];
    if (chibi) preloadGlb(chibi);
  }, [bossStyle]);

  // カメラの初期値（作るときだけ使う。以降の動きは BattleCameraRig が決める）
  const [initialCamera] = useState(() => ({
    position: [...BATTLE_CAMERA[stage].position] as [number, number, number],
    fov: BATTLE_CAMERA_FOV,
  }));
  return (
    <div
      className={`h-full w-full ${motion === 'hit' ? 'animate-shake-hit' : ''}`}
    >
      <Canvas
        shadows
        dpr={[1, 1.25]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={initialCamera}
      >
        <BattleCameraRig stage={stage} />
        <color attach="background" args={['#121423']} />
        <fog attach="fog" args={['#121423', 6.5, 16]} />

        <ambientLight intensity={0.75} />
        <directionalLight
          castShadow
          position={[4, 7, 5]}
          intensity={1.35}
          shadow-mapSize-width={512}
          shadow-mapSize-height={512}
        />
        <pointLight position={[-3.5, 2.6, 1]} intensity={1.2} color="#fb923c" distance={8} />
        <pointLight position={[3.5, 2.6, 1]} intensity={1.2} color="#fb923c" distance={8} />

        <DungeonPillarsAndFloor />
        {/* 敵足元の影（雑魚撃破で本体といっしょに消す。ボスはそのまま） */}
        <EnemyFootShadow fading={stage === 'mob' && motion === 'defeat'} />

        {stage === 'mob' ? (
          <ProceduralMobEnemy
            key={enemyKey}
            color={mobColor ?? bossColor}
            accentColor={mobAccentColor ?? accentColor}
            motion={motion}
            model={mobModel}
          />
        ) : (
          <ProceduralVoxelBoss
            style={bossStyle}
            color={bossColor}
            accentColor={accentColor}
            motion={motion}
          />
        )}

        <HitMagicCubes active={motion === 'hit'} />
        <AttackFireCubes active={motion === 'attack'} />
      </Canvas>
    </div>
  );
});
