'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BattleMotion, BossStyle, RanchMotion } from '@/types';
import {
  buildCrumblePieces,
  ChibiPopIn,
  CrumbleData,
  VoxelCrumble,
} from './BossDefeatCrumble';
import { MobDefeatSmoke } from './MobDefeatSmoke';
import { DEFEAT_CHIBI_AT_MS, DEFEAT_CRUMBLE_AT_MS } from './defeatTiming';
import { BOSS_MODELS, CHIBI_MODELS, GlbModelSpec } from './bossModels';
import { FittedGlb } from './GlbModel';

type DefeatPhase = 'none' | 'shake' | 'crumble' | 'chibi';

/** ボス撃破後のゆるキャラが喜んで回る速さ（ラジアン／秒）。約 3.1 秒で1回転 */
const CHIBI_HAPPY_SPIN_PER_SEC = 2.0;

/** 雑魚撃破：回りながら上へ浮いて縮み、この時間で大きさ0になって消える（煙 900ms の中で消える） */
export const MOB_DEFEAT_VANISH_MS = 650;
const MOB_DEFEAT_SPIN_PER_SEC = 14;
const MOB_DEFEAT_RISE_Y = 1.8;

// ==========================================
// 1. ダンジョン用：雑魚モンスター（model の .glb。ないとき・読み込めないときはボクセルの簡易モデル）
// ==========================================
const MOB_FLOOR_Y = 0.45;

export function ProceduralMobEnemy({
  color = '#38bdf8',
  accentColor = '#facc15',
  motion = 'idle',
  model,
}: {
  color?: string;
  accentColor?: string;
  motion?: BattleMotion;
  model?: GlbModelSpec;
}) {
  const groupRef = useRef<THREE.Group>(null);
  // 撃破演出の開始時刻と、そのときの大きさ・高さ（ここから0へ縮める）
  const defeatRef = useRef<{ start: number; scale: number; y: number } | null>(null);
  const isSlime = Boolean(model?.url.includes('slime'));

  useFrame((state, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const t = state.clock.elapsedTime;

    if (motion !== 'defeat') {
      defeatRef.current = null;
      g.visible = true;
    }

    if (motion === 'hit') {
      g.position.z = THREE.MathUtils.lerp(g.position.z, -1.1, delta * 14);
      g.position.x = Math.sin(t * 50) * 0.25;
      g.position.y = THREE.MathUtils.lerp(g.position.y, MOB_FLOOR_Y, delta * 12);
      g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, -0.15, delta * 12);
      g.rotation.z = Math.sin(t * 40) * 0.25;
      g.scale.setScalar(1);
      tintEmissive(g, _hitColor, 0.45);
    } else if (motion === 'attack') {
      g.position.z = THREE.MathUtils.lerp(g.position.z, 2.2, delta * 10);
      g.position.y = MOB_FLOOR_Y + Math.abs(Math.sin(t * 10)) * 0.22;
      g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0.15, delta * 10);
      g.scale.setScalar(1);
      tintEmissive(g, _mobAttackColor, 0.35);
    } else if (motion === 'defeat') {
      // 以前は lerp で 0.05 に近づけるだけだったので、小さな敵（と影）が残っていた。
      // 時間で 0 まで縮め、縮みきったら見えなくする（影も落とさない）
      if (!defeatRef.current) {
        defeatRef.current = { start: t, scale: g.scale.x, y: g.position.y };
      }
      const d = defeatRef.current;
      const k = Math.min(1, ((t - d.start) * 1000) / MOB_DEFEAT_VANISH_MS);
      const eased = 1 - (1 - k) * (1 - k);
      g.rotation.y += delta * MOB_DEFEAT_SPIN_PER_SEC;
      g.position.y = THREE.MathUtils.lerp(d.y, MOB_DEFEAT_RISE_Y, eased);
      g.scale.setScalar(d.scale * (1 - k));
      g.visible = k < 1;
    } else {
      g.position.z = THREE.MathUtils.lerp(g.position.z, 0, delta * 6);
      g.position.x = THREE.MathUtils.lerp(g.position.x, 0, delta * 6);
      g.rotation.z = THREE.MathUtils.lerp(g.rotation.z, 0, delta * 6);
      if (isSlime) {
        const squish = Math.sin(t * 3.4);
        g.position.y = THREE.MathUtils.lerp(
          g.position.y,
          MOB_FLOOR_Y + Math.max(0, squish) * 0.06,
          delta * 8
        );
        g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, delta * 6);
        g.rotation.y = Math.sin(t * 1.3) * 0.16;
        g.scale.set(1 - squish * 0.055, 1 + squish * 0.07, 1 - squish * 0.055);
      } else {
        const breath = Math.sin(t * 2.6);
        g.position.y = THREE.MathUtils.lerp(g.position.y, MOB_FLOOR_Y, delta * 8);
        g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0.03 + breath * 0.025, delta * 6);
        g.rotation.y = Math.sin(t * 1.35) * 0.18;
        g.scale.set(1 - breath * 0.015, 1 + breath * 0.025, 1 - breath * 0.015);
      }
      restoreEmissive(g);
    }
  });

  return (
    <>
    <MobDefeatSmoke active={motion === 'defeat'} />
    <group ref={groupRef} position={[0, MOB_FLOOR_Y, 0]}>
      {/* 足元を簡易モデルの胴の下端（グループの 0.45 下）にそろえる */}
      <group position={[0, -0.45, 0]}>
        {model ? (
          <FittedGlb spec={model} fallback={<ProceduralMobBody color={color} accentColor={accentColor} />} />
        ) : (
          <ProceduralMobBody color={color} accentColor={accentColor} />
        )}
      </group>
    </group>
    </>
  );
}

/** 雑魚の簡易ボクセルモデル（.glb が使えないとき） */
function ProceduralMobBody({ color, accentColor }: { color: string; accentColor: string }) {
  return (
    <group position={[0, 0.45, 0]}>
      {/* 下段ブロック */}
      <mesh castShadow receiveShadow position={[0, 0, 0]}>
        <boxGeometry args={[1.35, 0.9, 1.25]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
      {/* 上段ブロック */}
      <mesh castShadow position={[0, 0.55, 0]}>
        <boxGeometry args={[0.95, 0.45, 0.9]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
      {/* トゲ */}
      <mesh castShadow position={[0, 0.92, 0]}>
        <boxGeometry args={[0.3, 0.35, 0.3]} />
        <meshStandardMaterial color={accentColor} roughness={0.4} />
      </mesh>
      {/* 目 */}
      <mesh position={[-0.28, 0.15, 0.64]}>
        <boxGeometry args={[0.2, 0.26, 0.06]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      <mesh position={[0.28, 0.15, 0.64]}>
        <boxGeometry args={[0.2, 0.26, 0.06]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      {/* 怒り眉 */}
      <mesh position={[-0.28, 0.34, 0.65]} rotation={[0, 0, -0.25]}>
        <boxGeometry args={[0.26, 0.07, 0.06]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <mesh position={[0.28, 0.34, 0.65]} rotation={[0, 0, 0.25]}>
        <boxGeometry args={[0.26, 0.07, 0.06]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
    </group>
  );
}

// ==========================================
// 2. ダンジョン用：ボス（public/models の .glb。読み込めないときは角張りボクセルの簡易モデル）
// ==========================================
export function ProceduralVoxelBoss({
  style = 'dragon',
  color = '#dc2626',
  accentColor = '#facc15',
  motion = 'idle',
}: {
  style?: BossStyle;
  color?: string;
  accentColor?: string;
  motion?: BattleMotion;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const leftWingRef = useRef<THREE.Group>(null);
  const rightWingRef = useRef<THREE.Group>(null);
  const jawRef = useRef<THREE.Mesh>(null);
  const frameRef = useRef<THREE.Group>(null);
  const flashLightRef = useRef<THREE.PointLight>(null);
  const [defeatPhase, setDefeatPhase] = useState<DefeatPhase>('none');
  const [crumble, setCrumble] = useState<CrumbleData | null>(null);
  const defeatStartRef = useRef<number | null>(null);
  const crumbleStartRef = useRef<number | null>(null);

  // 撃破演出：震える → ぼろぼろ崩れる → ゆるキャラ登場
  useEffect(() => {
    if (motion !== 'defeat') {
      setDefeatPhase('none');
      setCrumble(null);
      defeatStartRef.current = null;
      crumbleStartRef.current = null;
      restoreEmissive(rootRef.current);
      return;
    }
    setDefeatPhase('shake');
    const crumbleTimer = setTimeout(() => {
      if (rootRef.current && frameRef.current) {
        setCrumble(buildCrumblePieces(rootRef.current, frameRef.current));
      }
      setDefeatPhase('crumble');
    }, DEFEAT_CRUMBLE_AT_MS);
    const chibiTimer = setTimeout(() => setDefeatPhase('chibi'), DEFEAT_CHIBI_AT_MS);
    return () => {
      clearTimeout(crumbleTimer);
      clearTimeout(chibiTimer);
    };
  }, [motion]);

  useFrame((state, delta) => {
    const g = rootRef.current;
    if (!g) return;
    const t = state.clock.elapsedTime;

    if (motion === 'hit') {
      g.position.z = THREE.MathUtils.lerp(g.position.z, -1.35, delta * 14);
      g.position.x = Math.sin(t * 55) * 0.22;
      g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, -0.25, delta * 12);
      tintEmissive(g, _hitColor, 0.45);
    } else if (motion === 'attack') {
      g.position.z = THREE.MathUtils.lerp(g.position.z, 2.3, delta * 10);
      g.position.y = 0.35 + Math.sin(t * 14) * 0.15;
      g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0.22, delta * 10);
      tintEmissive(g, _attackColor, 0.4);
    } else if (motion === 'defeat') {
      // 崩壊前：ガタガタ震えながら白く明滅する
      if (defeatStartRef.current === null) defeatStartRef.current = t;
      const k = Math.min(1, (t - defeatStartRef.current) / (DEFEAT_CRUMBLE_AT_MS / 1000));
      g.position.z = THREE.MathUtils.lerp(g.position.z, 0, delta * 8);
      g.position.y = THREE.MathUtils.lerp(g.position.y, 0, delta * 8);
      g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, delta * 8);
      g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, 0, delta * 8);
      g.position.x = Math.sin(t * 70) * 0.04 * (0.5 + k);
      g.rotation.z = Math.sin(t * 55) * 0.03 * (0.5 + k);
      tintEmissive(g, _hitColor, 0.25 + Math.abs(Math.sin(t * (10 + k * 20))) * 0.6 * k);
    } else {
      g.position.z = THREE.MathUtils.lerp(g.position.z, 0, delta * 6);
      g.position.x = THREE.MathUtils.lerp(g.position.x, 0, delta * 6);
      g.rotation.z = THREE.MathUtils.lerp(g.rotation.z, 0, delta * 6);
      g.position.y = Math.sin(t * 2.2) * 0.14;
      g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, delta * 6);
      g.rotation.y = Math.sin(t * 1.1) * 0.16;
      restoreEmissive(g);
    }

    // 崩壊の瞬間の閃光
    const light = flashLightRef.current;
    if (light) {
      if (defeatPhase === 'shake') {
        light.intensity = Math.abs(Math.sin(t * 18)) * 2;
      } else if (defeatPhase === 'crumble' || defeatPhase === 'chibi') {
        if (crumbleStartRef.current === null) crumbleStartRef.current = t;
        light.intensity = Math.max(0, 9 - (t - crumbleStartRef.current) * 10);
      } else {
        light.intensity = 0;
      }
    }

    // 翼の羽ばたき
    const flapSpeed = motion === 'attack' ? 14 : 3.8;
    const flapAngle = Math.sin(t * flapSpeed) * 0.28;
    if (leftWingRef.current) leftWingRef.current.rotation.z = 0.22 + flapAngle;
    if (rightWingRef.current) rightWingRef.current.rotation.z = -0.22 - flapAngle;
    if (jawRef.current) {
      jawRef.current.rotation.x = motion === 'attack' ? 0.35 : 0.05 + Math.sin(t * 2.2) * 0.04;
    }
  });

  const bossVisible = defeatPhase === 'none' || defeatPhase === 'shake';

  // .glb が読み込めないときに出す簡易ボクセルモデル
  const proceduralBoss = (
    <>
      {style === 'golem' ? (
        // ゴーレム型ボクセルボス
        <group position={[0, 0.9, 0]}>
          <mesh castShadow position={[0, 0.3, 0]}>
            <boxGeometry args={[1.9, 1.6, 1.3]} />
            <meshStandardMaterial color={color} roughness={0.7} />
          </mesh>
          {/* 岩肩パット */}
          <mesh castShadow position={[-1.25, 0.65, 0]}>
            <boxGeometry args={[0.8, 0.85, 0.9]} />
            <meshStandardMaterial color="#475569" roughness={0.8} />
          </mesh>
          <mesh castShadow position={[1.25, 0.65, 0]}>
            <boxGeometry args={[0.8, 0.85, 0.9]} />
            <meshStandardMaterial color="#475569" roughness={0.8} />
          </mesh>
          {/* 腕 */}
          <mesh castShadow position={[-1.3, -0.35, 0.25]}>
            <boxGeometry args={[0.55, 1.15, 0.6]} />
            <meshStandardMaterial color="#334155" roughness={0.8} />
          </mesh>
          <mesh castShadow position={[1.3, -0.35, 0.25]}>
            <boxGeometry args={[0.55, 1.15, 0.6]} />
            <meshStandardMaterial color="#334155" roughness={0.8} />
          </mesh>
          {/* 頭部・光るコア目 */}
          <mesh castShadow position={[0, 1.35, 0.1]}>
            <boxGeometry args={[1.0, 0.75, 0.9]} />
            <meshStandardMaterial color="#334155" roughness={0.75} />
          </mesh>
          <mesh position={[0, 1.35, 0.56]}>
            <boxGeometry args={[0.55, 0.18, 0.08]} />
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.8} />
          </mesh>
        </group>
      ) : style === 'slime' ? (
        // 大魔導スライム型ボクセルボス
        <group position={[0, 0.75, 0]}>
          <mesh castShadow position={[0, 0.2, 0]}>
            <boxGeometry args={[2.1, 1.45, 1.8]} />
            <meshStandardMaterial color={color} roughness={0.35} />
          </mesh>
          <mesh castShadow position={[0, 1.1, 0]}>
            <boxGeometry args={[1.4, 0.55, 1.3]} />
            <meshStandardMaterial color={color} roughness={0.35} />
          </mesh>
          {/* 王冠 */}
          <mesh castShadow position={[0, 1.55, 0]}>
            <boxGeometry args={[0.8, 0.35, 0.8]} />
            <meshStandardMaterial color={accentColor} roughness={0.3} />
          </mesh>
          <mesh position={[-0.4, 0.45, 0.92]}>
            <boxGeometry args={[0.25, 0.35, 0.08]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh position={[0.4, 0.45, 0.92]}>
            <boxGeometry args={[0.25, 0.35, 0.08]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
        </group>
      ) : style === 'ghost' ? (
        // ファントム型ボクセルボス
        <group position={[0, 1.15, 0]}>
          <mesh castShadow position={[0, 0.2, 0]}>
            <boxGeometry args={[1.55, 1.75, 1.3]} />
            <meshStandardMaterial color={color} roughness={0.5} />
          </mesh>
          <mesh castShadow position={[-1.15, 0.3, 0.3]}>
            <boxGeometry args={[0.55, 0.55, 0.8]} />
            <meshStandardMaterial color="#7c3aed" roughness={0.5} />
          </mesh>
          <mesh castShadow position={[1.15, 0.3, 0.3]}>
            <boxGeometry args={[0.55, 0.55, 0.8]} />
            <meshStandardMaterial color="#7c3aed" roughness={0.5} />
          </mesh>
          <mesh position={[-0.35, 0.5, 0.67]}>
            <boxGeometry args={[0.24, 0.24, 0.08]} />
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.8} />
          </mesh>
          <mesh position={[0.35, 0.5, 0.67]}>
            <boxGeometry args={[0.24, 0.24, 0.08]} />
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.8} />
          </mesh>
        </group>
      ) : (
        // 王道ボクセルドラゴンボス
        <group position={[0, 0.85, 0]}>
          {/* 胴体 */}
          <mesh castShadow position={[0, 0.25, 0]}>
            <boxGeometry args={[1.45, 1.35, 1.25]} />
            <meshStandardMaterial color={color} roughness={0.5} />
          </mesh>
          {/* クリーム色の腹甲パーツ */}
          <mesh castShadow position={[0, 0.18, 0.56]}>
            <boxGeometry args={[0.95, 1.05, 0.2]} />
            <meshStandardMaterial color="#fef3c7" roughness={0.6} />
          </mesh>
          {/* 脚2本 */}
          <mesh castShadow position={[-0.55, -0.62, 0.1]}>
            <boxGeometry args={[0.45, 0.5, 0.6]} />
            <meshStandardMaterial color={color} roughness={0.55} />
          </mesh>
          <mesh castShadow position={[0.55, -0.62, 0.1]}>
            <boxGeometry args={[0.45, 0.5, 0.6]} />
            <meshStandardMaterial color={color} roughness={0.55} />
          </mesh>
          {/* 首 */}
          <mesh castShadow position={[0, 1.05, 0.18]}>
            <boxGeometry args={[0.78, 0.55, 0.72]} />
            <meshStandardMaterial color={color} roughness={0.5} />
          </mesh>
          {/* 頭部 */}
          <mesh castShadow position={[0, 1.55, 0.35]}>
            <boxGeometry args={[1.15, 0.78, 1.05]} />
            <meshStandardMaterial color={color} roughness={0.45} />
          </mesh>
          {/* 鼻先・マズル */}
          <mesh castShadow position={[0, 1.5, 0.98]}>
            <boxGeometry args={[0.78, 0.42, 0.45]} />
            <meshStandardMaterial color={color} roughness={0.45} />
          </mesh>
          {/* 可動下顎 */}
          <mesh ref={jawRef} castShadow position={[0, 1.22, 0.85]}>
            <boxGeometry args={[0.7, 0.2, 0.55]} />
            <meshStandardMaterial color="#991b1b" roughness={0.5} />
          </mesh>
          {/* 鋭い眼光（イエロー） */}
          <mesh position={[-0.36, 1.65, 0.88]}>
            <boxGeometry args={[0.24, 0.16, 0.08]} />
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.65} />
          </mesh>
          <mesh position={[0.36, 1.65, 0.88]}>
            <boxGeometry args={[0.24, 0.16, 0.08]} />
            <meshStandardMaterial color={accentColor} emissive={accentColor} emissiveIntensity={0.65} />
          </mesh>
          {/* 2本の角 */}
          <mesh castShadow position={[-0.42, 2.18, 0.12]} rotation={[-0.25, 0, 0.15]}>
            <boxGeometry args={[0.22, 0.62, 0.22]} />
            <meshStandardMaterial color={accentColor} roughness={0.35} />
          </mesh>
          <mesh castShadow position={[0.42, 2.18, 0.12]} rotation={[-0.25, 0, -0.15]}>
            <boxGeometry args={[0.22, 0.62, 0.22]} />
            <meshStandardMaterial color={accentColor} roughness={0.35} />
          </mesh>
          {/* 左右の翼 */}
          <group ref={leftWingRef} position={[-0.72, 0.78, -0.25]}>
            <mesh castShadow position={[-0.75, 0.2, 0]}>
              <boxGeometry args={[1.45, 0.18, 0.72]} />
              <meshStandardMaterial color={accentColor} roughness={0.45} />
            </mesh>
            <mesh castShadow position={[-1.35, 0.45, -0.15]} rotation={[0, 0, 0.3]}>
              <boxGeometry args={[0.7, 0.16, 0.5]} />
              <meshStandardMaterial color="#b91c1c" roughness={0.45} />
            </mesh>
          </group>
          <group ref={rightWingRef} position={[0.72, 0.78, -0.25]}>
            <mesh castShadow position={[0.75, 0.2, 0]}>
              <boxGeometry args={[1.45, 0.18, 0.72]} />
              <meshStandardMaterial color={accentColor} roughness={0.45} />
            </mesh>
            <mesh castShadow position={[1.35, 0.45, -0.15]} rotation={[0, 0, -0.3]}>
              <boxGeometry args={[0.7, 0.16, 0.5]} />
              <meshStandardMaterial color="#b91c1c" roughness={0.45} />
            </mesh>
          </group>
          {/* 尻尾 */}
          <mesh castShadow position={[0, -0.15, -0.9]} rotation={[0.35, 0, 0]}>
            <boxGeometry args={[0.45, 0.45, 0.95]} />
            <meshStandardMaterial color={color} roughness={0.5} />
          </mesh>
          <mesh castShadow position={[0, 0.18, -1.35]} rotation={[0.5, 0, 0]}>
            <boxGeometry args={[0.3, 0.3, 0.55]} />
            <meshStandardMaterial color={accentColor} roughness={0.4} />
          </mesh>
        </group>
      )}
    </>
  );

  const chibiSpec = CHIBI_MODELS[style];

  return (
    <group ref={frameRef}>
      <group ref={rootRef} visible={bossVisible}>
        <FittedGlb spec={BOSS_MODELS[style]} fallback={proceduralBoss} />
      </group>
      <pointLight
        ref={flashLightRef}
        position={[0, 1.6, 1.6]}
        color="#fff7d6"
        intensity={0}
        distance={9}
      />
      {crumble && <VoxelCrumble data={crumble} />}
      {defeatPhase === 'chibi' && (
        <ChibiPopIn sparkleColor={accentColor}>
          {chibiSpec ? (
            <HappyGlbChibi
              spec={chibiSpec}
              fallback={
                <ProceduralChibiMonster
                  style={style}
                  color={color}
                  accentColor={accentColor}
                  state="happy"
                />
              }
            />
          ) : (
            <ProceduralChibiMonster
              style={style}
              color={color}
              accentColor={accentColor}
              state="happy"
            />
          )}
        </ChibiPopIn>
      )}
    </group>
  );
}

const _hitColor = new THREE.Color('#ffffff');
const _attackColor = new THREE.Color('#f97316');
const _mobAttackColor = new THREE.Color('#ef4444');

/** ゆるキャラ（.glb）：喜んでぴょんぴょん跳ねながら回る（ProceduralChibiMonster の happy と同じ動き） */
function HappyGlbChibi({ spec, fallback }: { spec: GlbModelSpec; fallback: React.ReactNode }) {
  const groupRef = useRef<THREE.Group>(null);
  useFrame((state, delta) => {
    const g = groupRef.current;
    if (!g) return;
    g.position.y = Math.abs(Math.sin(state.clock.elapsedTime * 4.5)) * 0.72;
    g.rotation.y += delta * CHIBI_HAPPY_SPIN_PER_SEC;
  });
  return (
    <group ref={groupRef}>
      <FittedGlb spec={spec} fallback={fallback} />
    </group>
  );
}

interface EmissiveCacheEntry {
  firstLeaf: THREE.Object3D | null;
  materials: THREE.MeshStandardMaterial[];
  tinted: boolean;
  lastHex: number;
  lastIntensity: number;
}

const emissiveCache = new WeakMap<THREE.Object3D, EmissiveCacheEntry>();

function getEmissiveEntry(root: THREE.Object3D): EmissiveCacheEntry {
  const firstLeaf = root.children[0]?.children[0] ?? root.children[0] ?? null;
  const cached = emissiveCache.get(root);
  if (cached && cached.firstLeaf === firstLeaf) {
    return cached;
  }
  const materials: THREE.MeshStandardMaterial[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const mat = m as THREE.MeshStandardMaterial;
      if (mat && mat.emissive) materials.push(mat);
    }
  });
  const entry: EmissiveCacheEntry = {
    firstLeaf,
    materials,
    tinted: false,
    lastHex: -1,
    lastIntensity: -1,
  };
  emissiveCache.set(root, entry);
  return entry;
}

/** ボス全体のマテリアルを光らせる（元の発光色は userData に退避） */
function tintEmissive(root: THREE.Object3D, color: THREE.Color, intensity: number) {
  const entry = getEmissiveEntry(root);
  const hex = color.getHex();
  if (entry.tinted && entry.lastHex === hex && Math.abs(entry.lastIntensity - intensity) < 1e-4) {
    return;
  }
  for (const mat of entry.materials) {
    if (mat.userData.origEmissive === undefined) {
      mat.userData.origEmissive = mat.emissive.getHex();
      mat.userData.origEmissiveIntensity = mat.emissiveIntensity;
    }
    mat.emissive.copy(color);
    mat.emissiveIntensity = intensity;
  }
  entry.tinted = true;
  entry.lastHex = hex;
  entry.lastIntensity = intensity;
}

/** tintEmissive で変えた発光色を元に戻す */
function restoreEmissive(root: THREE.Object3D | null) {
  if (!root) return;
  const entry = emissiveCache.get(root);
  if (!entry || !entry.tinted) return;
  for (const mat of entry.materials) {
    if (mat.userData.origEmissive === undefined) continue;
    mat.emissive.setHex(mat.userData.origEmissive);
    mat.emissiveIntensity = mat.userData.origEmissiveIntensity;
    delete mat.userData.origEmissive;
    delete mat.userData.origEmissiveIntensity;
  }
  entry.tinted = false;
  entry.lastHex = -1;
  entry.lastIntensity = -1;
}

// ==========================================
// 3. 牧場＆浄化後用：丸いローポリちびモンスター
// ==========================================
export function ProceduralChibiMonster({
  style = 'dragon',
  color = '#e11d48',
  accentColor = '#facc15',
  state = 'walk',
  selected = false,
}: {
  style?: BossStyle;
  color?: string;
  accentColor?: string;
  state?: RanchMotion;
  selected?: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const starGroupRef = useRef<THREE.Group>(null);
  const fireGroupRef = useRef<THREE.Group>(null);

  useFrame((clockState, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const t = clockState.clock.elapsedTime;

    if (state === 'happy') {
      const jump = Math.abs(Math.sin(t * 4.5)) * 0.72;
      g.position.y = jump;
      g.rotation.y += delta * CHIBI_HAPPY_SPIN_PER_SEC;
      g.rotation.z = 0;
    } else if (state === 'rampage') {
      g.position.y = Math.abs(Math.sin(t * 14)) * 0.16;
      g.position.x = Math.sin(t * 36) * 0.06;
      g.rotation.z = Math.sin(t * 28) * 0.1;
    } else if (state === 'gone') {
      g.position.y = 0.22 + Math.sin(t * 2) * 0.08;
      g.rotation.y = Math.sin(t * 0.8) * 0.3;
      g.rotation.z = 0;
    } else {
      // walk
      g.position.y = Math.abs(Math.sin(t * 4)) * 0.12;
      g.position.x = 0;
      g.rotation.y = Math.sin(t * 1.4) * 0.35;
      g.rotation.z = Math.sin(t * 4) * 0.06;
    }

    if (starGroupRef.current) {
      starGroupRef.current.rotation.y += delta * 2.5;
    }
    if (fireGroupRef.current) {
      fireGroupRef.current.rotation.y -= delta * 3.5;
      fireGroupRef.current.position.y = 0.4 + Math.sin(t * 10) * 0.08;
    }
  });

  const isGone = state === 'gone';
  const isRampage = state === 'rampage';
  const opacity = isGone ? 0.32 : 1;

  const chibiMesh = (
    <group ref={groupRef}>
      {style === 'slime' ? (
        <group position={[0, 0.48, 0]}>
          <mesh castShadow scale={[1.15, 0.9, 1.1]}>
            <sphereGeometry args={[0.58, 16, 14]} />
            <meshStandardMaterial
              color={color}
              roughness={0.35}
              transparent={isGone}
              opacity={opacity}
            />
          </mesh>
          {/* ちょこんと王冠/葉っぱ */}
          <mesh castShadow position={[0, 0.56, 0]}>
            <coneGeometry args={[0.2, 0.3, 6]} />
            <meshStandardMaterial color={accentColor} transparent={isGone} opacity={opacity} />
          </mesh>
          {/* つぶらな瞳 */}
          <mesh position={[-0.2, 0.08, 0.55]}>
            <sphereGeometry args={[0.08, 10, 10]} />
            <meshStandardMaterial color={isRampage ? '#ef4444' : '#0f172a'} />
          </mesh>
          <mesh position={[0.2, 0.08, 0.55]}>
            <sphereGeometry args={[0.08, 10, 10]} />
            <meshStandardMaterial color={isRampage ? '#ef4444' : '#0f172a'} />
          </mesh>
        </group>
      ) : style === 'ghost' ? (
        <group position={[0, 0.58, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.52, 16, 14]} />
            <meshStandardMaterial
              color="#f8fafc"
              roughness={0.5}
              transparent={isGone}
              opacity={opacity}
            />
          </mesh>
          <mesh castShadow position={[0, -0.25, 0]}>
            <cylinderGeometry args={[0.48, 0.56, 0.45, 14]} />
            <meshStandardMaterial
              color={color}
              roughness={0.5}
              transparent={isGone}
              opacity={opacity}
            />
          </mesh>
          {/* ほっぺ＆目 */}
          <mesh position={[-0.18, 0.1, 0.46]}>
            <sphereGeometry args={[0.08, 10, 10]} />
            <meshStandardMaterial color={isRampage ? '#ef4444' : '#0f172a'} />
          </mesh>
          <mesh position={[0.18, 0.1, 0.46]}>
            <sphereGeometry args={[0.08, 10, 10]} />
            <meshStandardMaterial color={isRampage ? '#ef4444' : '#0f172a'} />
          </mesh>
          <mesh position={[-0.28, -0.02, 0.42]}>
            <sphereGeometry args={[0.07, 8, 8]} />
            <meshStandardMaterial color="#f472b6" />
          </mesh>
          <mesh position={[0.28, -0.02, 0.42]}>
            <sphereGeometry args={[0.07, 8, 8]} />
            <meshStandardMaterial color="#f472b6" />
          </mesh>
        </group>
      ) : style === 'golem' ? (
        <group position={[0, 0.52, 0]}>
          <mesh castShadow>
            <dodecahedronGeometry args={[0.58, 1]} />
            <meshStandardMaterial
              color={color}
              roughness={0.7}
              transparent={isGone}
              opacity={opacity}
            />
          </mesh>
          <mesh castShadow position={[0, 0.45, 0.1]}>
            <sphereGeometry args={[0.35, 12, 10]} />
            <meshStandardMaterial
              color="#94a3b8"
              roughness={0.6}
              transparent={isGone}
              opacity={opacity}
            />
          </mesh>
          <mesh position={[0, 0.48, 0.42]}>
            <boxGeometry args={[0.26, 0.1, 0.08]} />
            <meshStandardMaterial
              color={isRampage ? '#ef4444' : accentColor}
              emissive={isRampage ? '#ef4444' : accentColor}
              emissiveIntensity={0.6}
            />
          </mesh>
        </group>
      ) : (
        // 丸ちびドラゴン
        <group position={[0, 0.52, 0]}>
          {/* ぽてっと胴体 */}
          <mesh castShadow position={[0, -0.05, 0]} scale={[1, 0.95, 0.92]}>
            <sphereGeometry args={[0.48, 16, 14]} />
            <meshStandardMaterial
              color={color}
              roughness={0.5}
              transparent={isGone}
              opacity={opacity}
            />
          </mesh>
          {/* クリームお腹 */}
          <mesh position={[0, -0.08, 0.25]} scale={[0.72, 0.72, 0.65]}>
            <sphereGeometry args={[0.38, 14, 12]} />
            <meshStandardMaterial
              color="#fef3c7"
              roughness={0.6}
              transparent={isGone}
              opacity={opacity}
            />
          </mesh>
          {/* 丸頭 */}
          <mesh castShadow position={[0, 0.46, 0.08]}>
            <sphereGeometry args={[0.42, 16, 14]} />
            <meshStandardMaterial
              color={color}
              roughness={0.48}
              transparent={isGone}
              opacity={opacity}
            />
          </mesh>
          {/* 小さな角2本 */}
          <mesh castShadow position={[-0.2, 0.85, 0.02]} rotation={[0, 0, 0.2]}>
            <coneGeometry args={[0.09, 0.24, 8]} />
            <meshStandardMaterial color={accentColor} transparent={isGone} opacity={opacity} />
          </mesh>
          <mesh castShadow position={[0.2, 0.85, 0.02]} rotation={[0, 0, -0.2]}>
            <coneGeometry args={[0.09, 0.24, 8]} />
            <meshStandardMaterial color={accentColor} transparent={isGone} opacity={opacity} />
          </mesh>
          {/* つぶらな目 */}
          <mesh position={[-0.17, 0.5, 0.44]}>
            <sphereGeometry args={[0.085, 10, 10]} />
            <meshStandardMaterial
              color={isRampage ? '#ef4444' : '#0f172a'}
              emissive={isRampage ? '#ef4444' : '#000000'}
              emissiveIntensity={isRampage ? 0.8 : 0}
            />
          </mesh>
          <mesh position={[0.17, 0.5, 0.44]}>
            <sphereGeometry args={[0.085, 10, 10]} />
            <meshStandardMaterial
              color={isRampage ? '#ef4444' : '#0f172a'}
              emissive={isRampage ? '#ef4444' : '#000000'}
              emissiveIntensity={isRampage ? 0.8 : 0}
            />
          </mesh>
          {/* 小さな翼 */}
          <mesh castShadow position={[-0.44, 0.14, -0.15]} rotation={[0, 0.2, 0.4]}>
            <boxGeometry args={[0.35, 0.22, 0.08]} />
            <meshStandardMaterial color={accentColor} transparent={isGone} opacity={opacity} />
          </mesh>
          <mesh castShadow position={[0.44, 0.14, -0.15]} rotation={[0, -0.2, -0.4]}>
            <boxGeometry args={[0.35, 0.22, 0.08]} />
            <meshStandardMaterial color={accentColor} transparent={isGone} opacity={opacity} />
          </mesh>
          {/* 尻尾 */}
          <mesh castShadow position={[0, -0.16, -0.45]} rotation={[-0.4, 0, 0]}>
            <coneGeometry args={[0.14, 0.4, 8]} />
            <meshStandardMaterial color={color} transparent={isGone} opacity={opacity} />
          </mesh>
        </group>
      )}

      {/* 喜びの星パーティクル */}
      {state === 'happy' && (
        <group ref={starGroupRef} position={[0, 1.25, 0]}>
          {[0, 1, 2, 3].map((idx) => {
            const angle = (idx * Math.PI) / 2;
            return (
              <mesh
                key={idx}
                position={[Math.cos(angle) * 0.72, 0, Math.sin(angle) * 0.72]}
              >
                <octahedronGeometry args={[0.12, 0]} />
                <meshStandardMaterial
                  color="#fde047"
                  emissive="#facc15"
                  emissiveIntensity={0.6}
                />
              </mesh>
            );
          })}
        </group>
      )}

      {/* 暴走中（3日放置）3D炎エフェクト */}
      {isRampage && (
        <group ref={fireGroupRef} position={[0, 0.45, 0]}>
          {[0, 1, 2, 3, 4].map((idx) => {
            const angle = (idx * Math.PI * 2) / 5;
            return (
              <mesh
                key={idx}
                position={[Math.cos(angle) * 0.68, (idx % 2) * 0.25, Math.sin(angle) * 0.68]}
              >
                <coneGeometry args={[0.14, 0.36, 5]} />
                <meshStandardMaterial
                  color={idx % 2 === 0 ? '#ef4444' : '#f97316'}
                  emissive="#ef4444"
                  emissiveIntensity={0.7}
                />
              </mesh>
            );
          })}
        </group>
      )}
    </group>
  );

  return (
    <group>
      {/* 選択中足元リング */}
      {selected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <ringGeometry args={[0.68, 0.86, 28]} />
          <meshBasicMaterial color="#facc15" side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* 家出中の足元？マークリング */}
      {isGone && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
          <ringGeometry args={[0.52, 0.64, 24]} />
          <meshBasicMaterial color="#94a3b8" side={THREE.DoubleSide} />
        </mesh>
      )}

      {chibiMesh}
    </group>
  );
}
