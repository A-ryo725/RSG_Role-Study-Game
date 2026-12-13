'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BattleMotion, BossStyle } from '@/types';
import { MOB_DEFEAT_VANISH_MS, ProceduralMobEnemy, ProceduralVoxelBoss } from './GlbOrFallback';
import { BATTLE_CAMERA, BATTLE_CAMERA_FOV } from './battleCamera';
import { BOSS_MODELS, CHIBI_MODELS, GlbModelSpec, MOB_MODELS } from './bossModels';
import { FittedGlb, preloadGlb } from './GlbModel';
import {
  Placement,
  STAGE_BACK_PLACEMENT,
  STAGE_PILLAR_PLACEMENTS,
  STAGE_PROP_PLACEMENTS,
  STAGE_THEMES,
  StageModelSpec,
  StageTheme,
  stageModelsOf,
} from './stageModels';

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

/**
 * .glb が読み込めないときの柱（石柱＋ゆらめく松明）。
 * x が負なら左の柱なので、松明は内側（右）に付ける。
 */
function FallbackPillar({ left, phase }: { left: boolean; phase: number }) {
  const flameRef = useRef<THREE.MeshStandardMaterial>(null);
  useFrame((state) => {
    if (flameRef.current) {
      flameRef.current.emissiveIntensity =
        0.75 + Math.sin(state.clock.elapsedTime * 10 + phase) * 0.25;
    }
  });
  const inward = left ? 0.52 : -0.52;
  return (
    <group position={[0, 1.8, 0]}>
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
          ref={flameRef}
          color="#fb923c"
          emissive="#f59e0b"
          emissiveIntensity={0.85}
        />
      </mesh>
    </group>
  );
}

/** ステージの置物を1つ置く（.glb。読み込めないときは fallback） */
function StageProp({
  spec,
  placement,
  fallback = null,
}: {
  spec: StageModelSpec;
  placement: Placement;
  fallback?: React.ReactNode;
}) {
  return (
    <group position={placement.position} rotation-y={placement.rotationY}>
      <group rotation-y={spec.rotationY ?? 0}>
        <FittedGlb spec={spec} castShadow={false} fallback={fallback} />
      </group>
    </group>
  );
}

/**
 * ボスのテーマのステージ：チェック柄の床・左右の柱・床の飾り・敵の後ろの背景物。
 * 柱が読み込めないときは石柱＋松明の簡易モデル、飾りと背景物は出さない。
 */
function DungeonStage({ theme }: { theme: StageTheme }) {
  const [floorA, floorB] = theme.floorColors;

  // 99個のメッシュを1枚のチェック柄テクスチャ床に統合（Draw Call削減）
  const floorTexture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = floorA;
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = floorB;
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillRect(32, 32, 32, 32);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(6, 5);
    return tex;
  }, [floorA, floorB]);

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
          color={floorTexture ? '#ffffff' : floorA}
          roughness={0.85}
        />
      </mesh>

      {STAGE_PILLAR_PLACEMENTS.map((placement, idx) => (
        <StageProp
          key={`pillar-${idx}`}
          spec={theme.pillar}
          placement={placement}
          fallback={<FallbackPillar left={placement.position[0] < 0} phase={idx * 1.7} />}
        />
      ))}
      {STAGE_PROP_PLACEMENTS.map((placement, idx) => (
        <StageProp key={`prop-${idx}`} spec={theme.prop} placement={placement} />
      ))}
      <StageProp spec={theme.back} placement={STAGE_BACK_PLACEMENT} />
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
    stageModelsOf(bossStyle).forEach(preloadGlb);
    preloadGlb(BOSS_MODELS[bossStyle]);
    const chibi = CHIBI_MODELS[bossStyle];
    if (chibi) preloadGlb(chibi);
  }, [bossStyle]);

  // ステージはルームのボスのテーマ（雑魚戦から同じ）
  const stageTheme = STAGE_THEMES[bossStyle];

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
        <color attach="background" args={[stageTheme.fogColor]} />
        <fog attach="fog" args={[stageTheme.fogColor, 6.5, 16]} />

        <ambientLight intensity={0.75} />
        <directionalLight
          castShadow
          position={[4, 7, 5]}
          intensity={1.35}
          shadow-mapSize-width={512}
          shadow-mapSize-height={512}
        />
        <pointLight position={[-3.5, 2.6, 1]} intensity={1.2} color={stageTheme.lightColor} distance={8} />
        <pointLight position={[3.5, 2.6, 1]} intensity={1.2} color={stageTheme.lightColor} distance={8} />

        <DungeonStage theme={stageTheme} />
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
