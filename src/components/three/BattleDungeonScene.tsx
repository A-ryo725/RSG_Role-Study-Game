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

/** バトル中の敵を照らすライティング設定 */
const AMBIENT_LIGHT_INTENSITY = 0.95;
const HEMI_LIGHT_INTENSITY = 0.65;
const MAIN_DIR_LIGHT_INTENSITY = 1.6;
const ENEMY_FILL_LIGHT_INTENSITY = 0.7;
const ENEMY_FRONT_LIGHT_POS: [number, number, number] = [0, 2.8, 3.2];
const ENEMY_FRONT_LIGHT_INTENSITY = 6.5;
const ENEMY_FRONT_LIGHT_DISTANCE = 7.5;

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
  const settledStageRef = useRef<'mob' | 'boss' | null>(null);
  const goalPos = useMemo(() => new THREE.Vector3(), []);
  const goalLook = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    if (settledStageRef.current === stage && lookAtRef.current) return;
    const pose = BATTLE_CAMERA[stage];
    goalPos.set(...pose.position);
    goalLook.set(...pose.target);
    if (!lookAtRef.current) {
      lookAtRef.current = goalLook.clone();
      camera.position.copy(goalPos);
      camera.lookAt(lookAtRef.current);
      settledStageRef.current = stage;
      return;
    }
    const k = 1 - Math.exp(-delta * CAMERA_EASE_PER_SEC);
    camera.position.lerp(goalPos, k);
    lookAtRef.current.lerp(goalLook, k);
    if (
      camera.position.distanceToSquared(goalPos) < 1e-6 &&
      lookAtRef.current.distanceToSquared(goalLook) < 1e-6
    ) {
      camera.position.copy(goalPos);
      lookAtRef.current.copy(goalLook);
      settledStageRef.current = stage;
    }
    camera.lookAt(lookAtRef.current);
  });

  return null;
}

function HitImpactEffect({ active, stage }: { active: boolean; stage: 'mob' | 'boss' }) {
  const groupRef = useRef<THREE.Group>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const outerRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const innerRingRef = useRef<THREE.Mesh>(null);
  const innerRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const sparkRefs = useRef<(THREE.Mesh | null)[]>([]);
  const sparkMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const flashLightRef = useRef<THREE.PointLight>(null);
  const startRef = useRef<number | null>(null);
  const sparkGeo = useMemo(() => new THREE.PlaneGeometry(0.045, 0.34), []);

  useEffect(() => () => sparkGeo.dispose(), [sparkGeo]);

  const sparks = useMemo(
    () =>
      Array.from({ length: 18 }).map((_, i) => ({
        angle: (i / 18) * Math.PI * 2 + (i % 3) * 0.21,
        speed: 2.6 + (i % 4) * 0.75,
        zSpeed: 0.45 + (i % 3) * 0.35,
        color: i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#fde047' : '#7dd3fc',
      })),
    []
  );

  useFrame((state) => {
    const g = groupRef.current;
    if (!g) return;
    if (!active) {
      if (startRef.current !== null || g.visible) {
        startRef.current = null;
        g.visible = false;
        if (flashLightRef.current) flashLightRef.current.intensity = 0;
      }
      return;
    }

    const t = state.clock.elapsedTime;
    if (startRef.current === null) startRef.current = t;
    const elapsed = t - startRef.current;
    const k = elapsed / 0.52;
    if (k >= 1) {
      if (g.visible) {
        g.visible = false;
        if (flashLightRef.current) flashLightRef.current.intensity = 0;
      }
      return;
    }

    g.visible = true;
    const eased = 1 - (1 - k) * (1 - k);

    if (outerRingRef.current && outerRingMatRef.current) {
      outerRingRef.current.scale.setScalar(0.3 + eased * 3.1);
      outerRingMatRef.current.opacity = (1 - k) * 0.9;
    }
    if (innerRingRef.current && innerRingMatRef.current) {
      innerRingRef.current.scale.setScalar(0.25 + eased * 1.95);
      innerRingMatRef.current.opacity = Math.max(0, 1 - k * 1.35);
    }

    sparks.forEach((s, idx) => {
      const mesh = sparkRefs.current[idx];
      const mat = sparkMatRefs.current[idx];
      if (!mesh || !mat) return;
      const dist = s.speed * eased * 0.9;
      mesh.position.set(
        Math.cos(s.angle) * dist,
        Math.sin(s.angle) * dist - 0.9 * elapsed * elapsed,
        s.zSpeed * eased
      );
      mesh.rotation.z = s.angle - Math.PI / 2;
      mesh.scale.set(1 - k * 0.4, 1 - k * 0.6, 1);
      mat.opacity = Math.max(0, 1 - k * 1.1);
    });

    if (flashLightRef.current) {
      flashLightRef.current.intensity = Math.max(0, (1 - k * 2.2) * 8);
    }
  });

  const centerY = stage === 'boss' ? 1.55 : 0.9;

  return (
    <group ref={groupRef} position={[0, centerY, 0.45]} visible={false}>
      <mesh ref={outerRingRef}>
        <ringGeometry args={[0.38, 0.52, 32]} />
        <meshBasicMaterial
          ref={outerRingMatRef}
          color="#fef08a"
          transparent
          opacity={0.9}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh ref={innerRingRef}>
        <ringGeometry args={[0.24, 0.36, 28]} />
        <meshBasicMaterial
          ref={innerRingMatRef}
          color="#ffffff"
          transparent
          opacity={1}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
      {sparks.map((s, idx) => (
        <mesh
          key={idx}
          geometry={sparkGeo}
          ref={(el) => {
            sparkRefs.current[idx] = el;
          }}
        >
          <meshBasicMaterial
            ref={(el) => {
              sparkMatRefs.current[idx] = el;
            }}
            color={s.color}
            transparent
            opacity={1}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
      <pointLight ref={flashLightRef} color="#fff7d6" intensity={0} distance={7} />
    </group>
  );
}

function EnemyAttackEffect({ active, stage }: { active: boolean; stage: 'mob' | 'boss' }) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const emberRefs = useRef<(THREE.Mesh | null)[]>([]);
  const emberMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const flashLightRef = useRef<THREE.PointLight>(null);
  const startRef = useRef<number | null>(null);
  const emberGeo = useMemo(() => new THREE.PlaneGeometry(0.05, 0.42), []);

  useEffect(() => () => emberGeo.dispose(), [emberGeo]);

  const embers = useMemo(
    () =>
      Array.from({ length: 14 }).map((_, i) => ({
        angle: (i / 14) * Math.PI * 2 + (i % 2) * 0.18,
        speed: 1.8 + (i % 3) * 0.55,
        zSpeed: 2.2 + (i % 4) * 0.45,
        color: i % 2 === 0 ? '#ef4444' : '#fb923c',
      })),
    []
  );

  useFrame((state) => {
    const g = groupRef.current;
    if (!g) return;
    if (!active) {
      if (startRef.current !== null || g.visible) {
        startRef.current = null;
        g.visible = false;
        if (flashLightRef.current) flashLightRef.current.intensity = 0;
      }
      return;
    }

    const t = state.clock.elapsedTime;
    if (startRef.current === null) startRef.current = t;
    const elapsed = t - startRef.current;
    const k = elapsed / 0.58;
    if (k >= 1) {
      if (g.visible) {
        g.visible = false;
        if (flashLightRef.current) flashLightRef.current.intensity = 0;
      }
      return;
    }

    g.visible = true;
    const eased = 1 - (1 - k) * (1 - k);

    if (ringRef.current && ringMatRef.current) {
      ringRef.current.position.z = 0.7 + eased * 2.6;
      ringRef.current.scale.setScalar(0.4 + eased * 2.8);
      ringMatRef.current.opacity = (1 - k) * 0.85;
    }

    embers.forEach((e, idx) => {
      const mesh = emberRefs.current[idx];
      const mat = emberMatRefs.current[idx];
      if (!mesh || !mat) return;
      const spread = e.speed * eased * 0.75;
      mesh.position.set(
        Math.cos(e.angle) * spread,
        Math.sin(e.angle) * spread * 0.75,
        0.5 + e.zSpeed * eased
      );
      mesh.rotation.z = e.angle - Math.PI / 2;
      mesh.scale.set(1 - k * 0.3, 1 - k * 0.5, 1);
      mat.opacity = Math.max(0, 1 - k * 1.15);
    });

    if (flashLightRef.current) {
      flashLightRef.current.intensity = Math.max(0, (1 - k * 1.8) * 7);
    }
  });

  const centerY = stage === 'boss' ? 1.5 : 0.9;

  return (
    <group ref={groupRef} position={[0, centerY, 0]} visible={false}>
      <mesh ref={ringRef}>
        <ringGeometry args={[0.35, 0.52, 32]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color="#ef4444"
          transparent
          opacity={0.85}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
      {embers.map((e, idx) => (
        <mesh
          key={idx}
          geometry={emberGeo}
          ref={(el) => {
            emberRefs.current[idx] = el;
          }}
        >
          <meshBasicMaterial
            ref={(el) => {
              emberMatRefs.current[idx] = el;
            }}
            color={e.color}
            transparent
            opacity={1}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
      <pointLight ref={flashLightRef} position={[0, 0, 1.5]} color="#ef4444" intensity={0} distance={8} />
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
        <FittedGlb spec={spec} castShadow={false} cloneMaterials={false} fallback={fallback} />
      </group>
    </group>
  );
}

/** 奥の壁の位置（床の奥の端） */
const BACK_WALL_Z = -5;
/** 床・壁の横幅（横長の画面でも端が映らない広さ） */
const STAGE_WIDTH = 30;

/** 決まった並びの乱数（描くたびに模様が変わらないように） */
function seededRandom(seed: number) {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

/** 石レンガの壁のテクスチャ（目地の色とレンガの色から作る） */
function useBrickTexture(mortar: string, brick: string) {
  const texture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const rand = seededRandom(7);
      ctx.fillStyle = mortar;
      ctx.fillRect(0, 0, size, size);
      const rows = 8;
      const cols = 4;
      const bh = size / rows;
      const bw = size / cols;
      const gap = 4;
      for (let r = 0; r < rows; r++) {
        const offset = r % 2 === 0 ? 0 : bw / 2;
        for (let c = -1; c < cols; c++) {
          const x = c * bw + offset;
          ctx.fillStyle = brick;
          ctx.fillRect(x + gap / 2, r * bh + gap / 2, bw - gap, bh - gap);
          // レンガごとに明るさを少し変える
          const shade = rand();
          ctx.fillStyle = shade < 0.5 ? `rgba(0,0,0,${0.35 * (0.5 - shade)})` : `rgba(255,255,255,${0.12 * (shade - 0.5)})`;
          ctx.fillRect(x + gap / 2, r * bh + gap / 2, bw - gap, bh - gap);
          // 上の縁のハイライト
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          ctx.fillRect(x + gap / 2, r * bh + gap / 2, bw - gap, 3);
          // ひび・欠け
          if (rand() < 0.25) {
            ctx.strokeStyle = 'rgba(0,0,0,0.45)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            const sx = x + gap + rand() * (bw - gap * 2);
            ctx.moveTo(sx, r * bh + gap);
            ctx.lineTo(sx + (rand() - 0.5) * 14, r * bh + bh * 0.5);
            ctx.lineTo(sx + (rand() - 0.5) * 18, r * bh + bh - gap);
            ctx.stroke();
          }
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(STAGE_WIDTH / 4, 10 / 4);
    return tex;
  }, [mortar, brick]);

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  return texture;
}

/** 中心が明るく外へ消えるぼかし円のテクスチャ（後光・窓の光に使う） */
function useGlowTexture() {
  const texture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(canvas);
  }, []);

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  return texture;
}

/** 壁の窓（アーチ形の穴から光がもれる）。光は少しゆらめく */
function GlowingWindow({
  position,
  color,
  glowTexture,
  phase,
}: {
  position: [number, number, number];
  color: string;
  glowTexture: THREE.Texture | null;
  phase: number;
}) {
  const glowRef = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((state) => {
    if (glowRef.current) {
      glowRef.current.opacity = 0.32 + Math.sin(state.clock.elapsedTime * 2.2 + phase) * 0.08;
    }
  });
  return (
    <group position={position}>
      {/* 窓の枠（暗い縁） */}
      <mesh position={[0, 0, 0.01]}>
        <planeGeometry args={[1.1, 1.9]} />
        <meshBasicMaterial color="#05060a" />
      </mesh>
      <mesh position={[0, 0.95, 0.01]}>
        <circleGeometry args={[0.55, 20, 0, Math.PI]} />
        <meshBasicMaterial color="#05060a" />
      </mesh>
      {/* 窓の奥の光 */}
      <mesh position={[0, -0.05, 0.02]}>
        <planeGeometry args={[0.8, 1.7]} />
        <meshBasicMaterial color={color} transparent opacity={0.55} />
      </mesh>
      <mesh position={[0, 0.8, 0.02]}>
        <circleGeometry args={[0.4, 20, 0, Math.PI]} />
        <meshBasicMaterial color={color} transparent opacity={0.55} />
      </mesh>
      {/* 縦の格子 */}
      {[-0.2, 0, 0.2].map((x) => (
        <mesh key={x} position={[x, 0.2, 0.03]}>
          <planeGeometry args={[0.06, 2.0]} />
          <meshBasicMaterial color="#05060a" />
        </mesh>
      ))}
      {/* まわりにもれる光 */}
      {glowTexture && (
        <mesh position={[0, 0.3, 0.05]}>
          <planeGeometry args={[3.2, 3.6]} />
          <meshBasicMaterial
            ref={glowRef}
            map={glowTexture}
            color={color}
            transparent
            opacity={0.32}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            fog={false}
          />
        </mesh>
      )}
    </group>
  );
}

/** 空中をゆっくり昇る光の粒（火の粉・魔力のちり） */
function FloatingMotes({ color, count = 70 }: { color: string; count?: number }) {
  const pointsRef = useRef<THREE.Points>(null);
  const { geometry, seeds } = useMemo(() => {
    const rand = seededRandom(42);
    const positions = new Float32Array(count * 3);
    const s = Array.from({ length: count }).map(() => ({
      x: (rand() - 0.5) * 16,
      z: BACK_WALL_Z + 0.5 + rand() * 6.5,
      speed: 0.15 + rand() * 0.35,
      sway: rand() * Math.PI * 2,
      offset: rand() * 6,
    }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geo, seeds: s };
  }, [count]);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const attr = geometry.getAttribute('position') as THREE.BufferAttribute;
    seeds.forEach((m, i) => {
      const y = ((t * m.speed + m.offset) % 6) + 0.1;
      attr.setXYZ(i, m.x + Math.sin(t * 0.6 + m.sway) * 0.35, y, m.z);
    });
    attr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        color={color}
        size={0.07}
        sizeAttenuation
        transparent
        opacity={0.85}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/**
 * 柱・背景物のさらに奥：石レンガの壁、背景物の後ろの後光、光のもれる窓、漂う光の粒。
 * 色はボスのテーマに合わせる。
 */
function StageBackdrop({ theme }: { theme: StageTheme }) {
  const [mortar, brick] = theme.wallColors;
  const brickTexture = useBrickTexture(mortar, brick);
  const glowTexture = useGlowTexture();
  const haloRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame((state) => {
    if (haloRef.current) {
      haloRef.current.opacity = 0.38 + Math.sin(state.clock.elapsedTime * 1.3) * 0.07;
    }
  });

  return (
    <group>
      {/* 奥の壁 */}
      <mesh position={[0, 5, BACK_WALL_Z]}>
        <planeGeometry args={[STAGE_WIDTH, 10]} />
        <meshStandardMaterial
          map={brickTexture ?? undefined}
          color={brickTexture ? '#ffffff' : brick}
          roughness={0.95}
        />
      </mesh>
      {/* 壁の根元の暗がり（床とのつなぎ目をなじませる） */}
      <mesh position={[0, 0.6, BACK_WALL_Z + 0.02]}>
        <planeGeometry args={[STAGE_WIDTH, 1.2]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.45} depthWrite={false} />
      </mesh>

      {/* 背景物の後ろの後光 */}
      {glowTexture && (
        <mesh position={[0, 2.4, BACK_WALL_Z + 0.1]}>
          <planeGeometry args={[9, 7]} />
          <meshBasicMaterial
            ref={haloRef}
            map={glowTexture}
            color={theme.lightColor}
            transparent
            opacity={0.38}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            fog={false}
          />
        </mesh>
      )}

      {/* 左右の窓 */}
      {[-6.2, 6.2, -10.5, 10.5].map((x, idx) => (
        <GlowingWindow
          key={x}
          position={[x, 3.1, BACK_WALL_Z + 0.03]}
          color={theme.lightColor}
          glowTexture={glowTexture}
          phase={idx * 1.9}
        />
      ))}

      <FloatingMotes color={theme.lightColor} />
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
    tex.repeat.set(STAGE_WIDTH / 2, 5);
    return tex;
  }, [floorA, floorB]);

  useEffect(() => {
    return () => {
      floorTexture?.dispose();
    };
  }, [floorTexture]);

  return (
    <group>
      <StageBackdrop theme={theme} />
      {/* 統合済み床プレート */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, 0, 0]}>
        <planeGeometry args={[STAGE_WIDTH, 10]} />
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
  // まず今表示するステージと現在の雑魚モデルだけを最優先で読み込み、
  // 残りの雑魚・ボス・ゆるキャラは帯域競合を避けて少し遅らせて先読みする
  useEffect(() => {
    stageModelsOf(bossStyle).forEach(preloadGlb);
    if (mobModel) preloadGlb(mobModel);
  }, [bossStyle, mobModel]);

  useEffect(() => {
    const preloadLater = () => {
      preloadGlb(BOSS_MODELS[bossStyle]);
      const chibi = CHIBI_MODELS[bossStyle];
      if (chibi) preloadGlb(chibi);
      MOB_MODELS.forEach((spec) => {
        if (spec.url !== mobModel?.url) preloadGlb(spec);
      });
    };
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(preloadLater, { timeout: 1200 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preloadLater, 400);
    return () => window.clearTimeout(timer);
  }, [bossStyle, mobModel?.url]);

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

        <ambientLight intensity={AMBIENT_LIGHT_INTENSITY} />
        <hemisphereLight args={['#fff7ed', '#334155', HEMI_LIGHT_INTENSITY]} />
        <directionalLight
          castShadow
          position={[4, 7, 5]}
          intensity={MAIN_DIR_LIGHT_INTENSITY}
          shadow-mapSize-width={512}
          shadow-mapSize-height={512}
        />
        {/* 敵の正面・左側面を照らす補助ライト（ダンジョン奥の雰囲気は保ちつつ敵を見やすくする） */}
        <directionalLight position={[-3, 2.5, 4]} intensity={ENEMY_FILL_LIGHT_INTENSITY} color="#e2e8f0" />
        <pointLight
          position={ENEMY_FRONT_LIGHT_POS}
          intensity={ENEMY_FRONT_LIGHT_INTENSITY}
          distance={ENEMY_FRONT_LIGHT_DISTANCE}
          decay={2}
          color="#fff9ed"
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

        <HitImpactEffect active={motion === 'hit'} stage={stage} />
        <EnemyAttackEffect active={motion === 'attack'} stage={stage} />
      </Canvas>
    </div>
  );
});
