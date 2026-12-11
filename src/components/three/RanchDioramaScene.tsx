'use client';

import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Billboard, OrbitControls, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { getBossAssetUrls } from '@/lib/bossAssets';
import { BossStyle, RanchMonster, RanchMotion, RanchWordItem } from '@/types';

const ISLAND_POSITIONS: [number, number, number][] = [
  [-2.75, 0.25, 1.35],
  [2.15, 0.25, 1.15],
  [-1.65, 0.25, -1.05],
  [2.25, 0.25, -1.25],
  [-0.25, 0.25, 2.75],
];

// 事前透過済みゆるキャラ画像を 3D ビルボードとして描画
function ChibiSpritePlane({
  style,
  state,
}: {
  style: BossStyle;
  state: RanchMotion;
}) {
  const textureUrl = getBossAssetUrls(style).chibi;
  const tex = useTexture(textureUrl);

  useEffect(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
  }, [tex]);

  const isGone = state === 'gone';
  const isRampage = state === 'rampage';

  return (
    <Billboard follow lockX={false} lockY={false} lockZ={false}>
      <mesh position={[0, 0.82, 0]}>
        <planeGeometry args={[1.65, 1.65]} />
        <meshBasicMaterial
          map={tex}
          transparent
          alphaTest={0.05}
          opacity={isGone ? 0.36 : 1}
          color={isRampage ? '#ffbbbb' : '#ffffff'}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </Billboard>
  );
}

// 頭上の名前＆状態木札（React 19 と Html の同期アンマウント競合を防ぐ軽量 3D ビルボード）
function NameplateBillboard({
  label,
  state,
  selected,
  onSelect,
}: {
  label: string;
  state: RanchMotion;
  selected: boolean;
  onSelect: () => void;
}) {
  const texture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const w = 320;
    const h = 80;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const bg =
        state === 'rampage'
          ? '#dc2626'
          : state === 'gone'
          ? '#334155'
          : selected
          ? '#fcd34d'
          : '#2a170a';
      const border =
        state === 'rampage'
          ? '#fde047'
          : state === 'gone'
          ? '#cbd5e1'
          : selected
          ? '#3a210d'
          : '#d4a64a';
      const text =
        selected && state !== 'rampage' && state !== 'gone' ? '#2d1807' : '#fffbeb';

      const pad = 6;
      const r = 18;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, r);
      } else {
        ctx.rect(pad, pad, w - pad * 2, h - pad * 2);
      }
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = border;
      ctx.stroke();

      ctx.fillStyle = text;
      ctx.font = '900 28px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, w / 2, h / 2 + 2, w - 36);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [label, state, selected]);

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  if (!texture) return null;

  return (
    <Billboard follow position={[0, 1.92, 0]}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <planeGeometry args={[1.6, 0.4]} />
        <meshBasicMaterial
          map={texture}
          transparent
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </Billboard>
  );
}

// 日本語テキストを1文字単位で計測して指定行数以内に折り返す
function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text.trim());
  if (chars.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < chars.length; i++) {
    const next = current + chars[i];
    if (ctx.measureText(next).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = chars[i];
      if (lines.length === maxLines - 1) {
        const rest = current + chars.slice(i + 1).join('');
        let truncated = rest;
        while (
          truncated.length > 1 &&
          ctx.measureText(`${truncated}…`).width > maxWidth
        ) {
          truncated = truncated.slice(0, -1);
        }
        lines.push(
          ctx.measureText(rest).width <= maxWidth ? rest : `${truncated}…`
        );
        return lines;
      }
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

// 頭上に浮かぶ重要ワードの吹き出し（CanvasTexture で React 19 でも安全に描画）
function SpeechBubbleBillboard({
  speech,
  state,
  onClick,
}: {
  speech: RanchWordItem;
  state: RanchMotion;
  onClick?: () => void;
}) {
  const texture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const w = 640;
    const h = 190;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const bg =
        state === 'rampage'
          ? '#fef2f2'
          : state === 'gone'
          ? '#f1f5f9'
          : '#fffdf5';
      const border =
        state === 'rampage'
          ? '#dc2626'
          : state === 'gone'
          ? '#64748b'
          : '#7c4d21';
      const wordColor =
        state === 'rampage'
          ? '#b91c1c'
          : state === 'gone'
          ? '#334155'
          : '#9a3412';

      const pad = 10;
      const tailH = 22;
      const boxH = h - pad * 2 - tailH;
      const boxW = w - pad * 2;
      const r = 24;
      const cx = w / 2;
      const bottomY = pad + boxH;

      ctx.beginPath();
      ctx.moveTo(pad + r, pad);
      ctx.lineTo(pad + boxW - r, pad);
      ctx.quadraticCurveTo(pad + boxW, pad, pad + boxW, pad + r);
      ctx.lineTo(pad + boxW, bottomY - r);
      ctx.quadraticCurveTo(pad + boxW, bottomY, pad + boxW - r, bottomY);
      ctx.lineTo(cx + 18, bottomY);
      ctx.lineTo(cx, bottomY + tailH);
      ctx.lineTo(cx - 18, bottomY);
      ctx.lineTo(pad + r, bottomY);
      ctx.quadraticCurveTo(pad, bottomY, pad, bottomY - r);
      ctx.lineTo(pad, pad + r);
      ctx.quadraticCurveTo(pad, pad, pad + r, pad);
      ctx.closePath();

      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = border;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = wordColor;
      ctx.font = '900 28px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
      ctx.fillText(`💬 【${speech.word}】`, cx, pad + 34, boxW - 44);

      ctx.fillStyle = '#2d1807';
      ctx.font = '700 24px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
      const lines = wrapCanvasLines(ctx, speech.line, boxW - 52, 2);
      if (lines.length === 1) {
        ctx.fillText(lines[0], cx, pad + 98, boxW - 52);
      } else if (lines.length >= 2) {
        ctx.fillText(lines[0], cx, pad + 82, boxW - 52);
        ctx.fillText(lines[1], cx, pad + 116, boxW - 52);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [speech.word, speech.line, state]);

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  if (!texture) return null;

  return (
    <Billboard follow position={[0, 2.74, 0]}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onClick?.();
        }}
      >
        <planeGeometry args={[3.1, 0.92]} />
        <meshBasicMaterial
          map={texture}
          transparent
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </Billboard>
  );
}

function RanchMonsterActor({
  monster,
  basePosition,
  selected,
  index,
  activeSpeech,
  onNextSpeech,
  onSelect,
}: {
  monster: RanchMonster;
  basePosition: [number, number, number];
  selected: boolean;
  index: number;
  activeSpeech?: RanchWordItem | null;
  onNextSpeech?: () => void;
  onSelect: () => void;
}) {
  const actorRef = useRef<THREE.Group>(null);
  const motionGroupRef = useRef<THREE.Group>(null);
  const starGroupRef = useRef<THREE.Group>(null);
  const fireGroupRef = useRef<THREE.Group>(null);

  const isHappy = monster.state === 'happy';
  const isRampage = monster.state === 'rampage';
  const isGone = monster.state === 'gone';

  useFrame((clockState, delta) => {
    const actor = actorRef.current;
    const g = motionGroupRef.current;
    if (!actor || !g) return;
    const t = clockState.clock.elapsedTime + index * 1.4;

    if (monster.state === 'walk') {
      // 広くなった草原をのびのびお散歩
      actor.position.x = basePosition[0] + Math.sin(t * 0.48) * 0.62;
      actor.position.z = basePosition[2] + Math.cos(t * 0.39) * 0.48;
      g.position.y = Math.abs(Math.sin(t * 3.6)) * 0.14;
      g.position.x = 0;
      g.rotation.z = Math.sin(t * 3.6) * 0.05;
    } else if (monster.state === 'happy') {
      actor.position.x = THREE.MathUtils.lerp(actor.position.x, basePosition[0], delta * 6);
      actor.position.z = THREE.MathUtils.lerp(actor.position.z, basePosition[2], delta * 6);
      g.position.y = Math.abs(Math.sin(t * 4.8)) * 0.72;
      g.position.x = 0;
      g.rotation.z = Math.sin(t * 4.8) * 0.08;
    } else if (monster.state === 'rampage') {
      actor.position.x = THREE.MathUtils.lerp(actor.position.x, basePosition[0], delta * 8);
      actor.position.z = THREE.MathUtils.lerp(actor.position.z, basePosition[2], delta * 8);
      g.position.x = Math.sin(t * 38) * 0.07;
      g.position.y = Math.abs(Math.sin(t * 14)) * 0.16;
      g.rotation.z = Math.sin(t * 30) * 0.09;
    } else {
      // gone
      actor.position.x = basePosition[0];
      actor.position.z = basePosition[2];
      g.position.y = 0.22 + Math.sin(t * 2.0) * 0.1;
      g.position.x = 0;
      g.rotation.z = 0;
    }

    if (starGroupRef.current) {
      starGroupRef.current.rotation.y += delta * 2.6;
    }
    if (fireGroupRef.current) {
      fireGroupRef.current.rotation.y -= delta * 3.8;
      fireGroupRef.current.position.y = 0.5 + Math.sin(t * 10) * 0.08;
    }
  });

  const badgeLabel = isRampage
    ? `🔥 ${monster.name}`
    : isGone
    ? `👻 ${monster.name}`
    : isHappy
    ? `✨ ${monster.name}`
    : monster.name;

  return (
    <group
      ref={actorRef}
      position={basePosition}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {/* 足元の地面影 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.56, 20]} />
        <meshBasicMaterial color="#0b2914" transparent opacity={isGone ? 0.16 : 0.35} />
      </mesh>

      {/* 状態・選択リング */}
      {(selected || isRampage || isGone) && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <ringGeometry args={[0.64, 0.82, 24]} />
          <meshBasicMaterial
            color={
              isRampage ? '#ef4444' : isGone ? '#94a3b8' : '#facc15'
            }
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* キャラクター本体＋モーション */}
      <group ref={motionGroupRef}>
        <Suspense fallback={null}>
          <ChibiSpritePlane style={monster.style} state={monster.state} />
        </Suspense>

        {/* 喜び：3D黄金星 */}
        {isHappy && (
          <group ref={starGroupRef} position={[0, 1.55, 0]}>
            {[0, 1, 2, 3].map((idx) => {
              const angle = (idx * Math.PI) / 2;
              return (
                <mesh
                  key={idx}
                  position={[Math.cos(angle) * 0.72, 0, Math.sin(angle) * 0.72]}
                >
                  <octahedronGeometry args={[0.13, 0]} />
                  <meshStandardMaterial
                    color="#fde047"
                    emissive="#facc15"
                    emissiveIntensity={0.65}
                  />
                </mesh>
              );
            })}
          </group>
        )}

        {/* 暴走：3D炎パーティクル */}
        {isRampage && (
          <group ref={fireGroupRef} position={[0, 0.5, 0]}>
            {[0, 1, 2, 3, 4].map((idx) => {
              const angle = (idx * Math.PI * 2) / 5;
              return (
                <mesh
                  key={idx}
                  position={[
                    Math.cos(angle) * 0.74,
                    (idx % 2) * 0.26,
                    Math.sin(angle) * 0.74,
                  ]}
                >
                  <coneGeometry args={[0.14, 0.38, 5]} />
                  <meshStandardMaterial
                    color={idx % 2 === 0 ? '#ef4444' : '#f97316'}
                    emissive="#ef4444"
                    emissiveIntensity={0.75}
                  />
                </mesh>
              );
            })}
          </group>
        )}
      </group>

      {/* 頭上ラベル木札（軽量 3D ビルボード） */}
      <NameplateBillboard
        label={badgeLabel}
        state={monster.state}
        selected={selected}
        onSelect={onSelect}
      />

      {/* 選択中モンスターの頭上重要ワード吹き出し */}
      {selected && activeSpeech && (
        <SpeechBubbleBillboard
          speech={activeSpeech}
          state={monster.state}
          onClick={onNextSpeech}
        />
      )}
    </group>
  );
}

function DriftingClouds() {
  const cloudGroupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!cloudGroupRef.current) return;
    cloudGroupRef.current.rotation.y = state.clock.elapsedTime * 0.032;
  });

  const clouds: { pos: [number, number, number]; scale: number }[] = [
    { pos: [-7.4, 5.4, -4.8], scale: 1.25 },
    { pos: [6.8, 5.8, -3.8], scale: 1.15 },
    { pos: [0.8, 6.2, -7.4], scale: 1.35 },
    { pos: [-8.6, 3.6, 2.8], scale: 0.9 },
    { pos: [8.4, 4.1, 3.4], scale: 0.95 },
    // 浮遊島の下を漂う低い雲（浮遊感を強調）
    { pos: [-6.4, -2.9, -2.2], scale: 0.85 },
    { pos: [6.2, -3.4, 2.5], scale: 0.8 },
  ];

  return (
    <group ref={cloudGroupRef}>
      {clouds.map(({ pos, scale }, idx) => (
        <group key={idx} position={pos} scale={scale}>
          <mesh>
            <sphereGeometry args={[0.72, 10, 8]} />
            <meshStandardMaterial color="#ffffff" roughness={0.95} />
          </mesh>
          <mesh position={[0.6, -0.08, 0.12]}>
            <sphereGeometry args={[0.52, 10, 8]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.95} />
          </mesh>
          <mesh position={[-0.56, -0.1, -0.05]}>
            <sphereGeometry args={[0.48, 10, 8]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.95} />
          </mesh>
          <mesh position={[0.14, 0.22, -0.16]}>
            <sphereGeometry args={[0.45, 10, 8]} />
            <meshStandardMaterial color="#ffffff" roughness={0.95} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// 草原を舞う光の粒＆蝶々のようなふんわりパーティクル
function FloatingSkyParticles() {
  const particleRefs = useRef<(THREE.Mesh | null)[]>([]);

  const particles = useMemo(
    () => [
      { base: [-3.4, 1.4, 1.8] as [number, number, number], color: '#fef08a', size: 0.085, speed: 1.1, phase: 0.2 },
      { base: [-1.2, 2.1, -0.4] as [number, number, number], color: '#fbcfe8', size: 0.095, speed: 0.9, phase: 1.3 },
      { base: [1.8, 1.7, 2.4] as [number, number, number], color: '#ffffff', size: 0.075, speed: 1.25, phase: 2.1 },
      { base: [3.2, 2.3, -1.2] as [number, number, number], color: '#fef08a', size: 0.09, speed: 0.85, phase: 3.0 },
      { base: [-4.1, 1.9, -1.5] as [number, number, number], color: '#bae6fd', size: 0.08, speed: 1.05, phase: 3.9 },
      { base: [0.4, 2.6, 1.2] as [number, number, number], color: '#fde047', size: 0.09, speed: 0.95, phase: 4.7 },
      { base: [2.6, 1.5, 0.2] as [number, number, number], color: '#fbcfe8', size: 0.085, speed: 1.15, phase: 5.4 },
      { base: [-2.2, 1.6, 3.3] as [number, number, number], color: '#ffffff', size: 0.075, speed: 1.0, phase: 0.8 },
      { base: [0.9, 1.9, -2.1] as [number, number, number], color: '#fef08a', size: 0.08, speed: 1.2, phase: 1.9 },
      { base: [-0.6, 1.3, 0.8] as [number, number, number], color: '#bae6fd', size: 0.08, speed: 0.88, phase: 2.8 },
      { base: [4.0, 1.8, 1.5] as [number, number, number], color: '#ffffff', size: 0.075, speed: 1.08, phase: 3.6 },
      { base: [-2.9, 2.4, -2.5] as [number, number, number], color: '#fde047', size: 0.085, speed: 0.92, phase: 4.5 },
    ],
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    particleRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const p = particles[idx];
      mesh.position.x = p.base[0] + Math.sin(t * p.speed + p.phase) * 0.45;
      mesh.position.y = p.base[1] + Math.sin(t * (p.speed * 1.3) + p.phase) * 0.35;
      mesh.position.z = p.base[2] + Math.cos(t * (p.speed * 0.8) + p.phase) * 0.4;
      mesh.rotation.y = t * 1.8 + p.phase;
    });
  });

  return (
    <group>
      {particles.map((p, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            particleRefs.current[idx] = el;
          }}
          position={p.base}
        >
          <octahedronGeometry args={[p.size, 0]} />
          <meshBasicMaterial color={p.color} transparent opacity={0.85} />
        </mesh>
      ))}
    </group>
  );
}

const WATERFALL_ANGLE = 0.58; // 池〜崖の落ち口の方角（rad）

function PondAndWaterfall() {
  const dropRefs = useRef<(THREE.Mesh | null)[]>([]);
  const mistRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    dropRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      mesh.position.y -= delta * (2.5 + (idx % 3) * 0.42);
      if (mesh.position.y < -4.25) {
        mesh.position.y = 0.08;
      }
    });
    if (mistRef.current) {
      mistRef.current.rotation.y = t * 0.55;
      const pulse = 1 + Math.sin(t * 3.0) * 0.1;
      mistRef.current.scale.set(pulse, 1, pulse);
    }
  });

  // ローカル座標で +X 方向が「池 → 島の縁（r=6.25）→ 岩盤側面」になるよう統一回転
  return (
    <group rotation={[0, -WATERFALL_ANGLE, 0]}>
      {/* 青く澄んだ池 ＋ 縁石 */}
      <group position={[4.35, 0.25, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.22, 24]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0284c7"
            emissiveIntensity={0.22}
            roughness={0.14}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
          <ringGeometry args={[1.18, 1.36, 24]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.88} />
        </mesh>
      </group>

      {/* 池から島の縁へ直接繋がる幅広の小川 */}
      <mesh position={[5.62, 0.256, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.28, 1.18]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#0284c7"
          emissiveIntensity={0.25}
          roughness={0.14}
          transparent
          opacity={0.9}
        />
      </mesh>
      {/* 小川の明るい水流ライン */}
      <mesh position={[5.65, 0.262, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.14, 0.62]} />
        <meshBasicMaterial color="#bae6fd" transparent opacity={0.55} />
      </mesh>

      {/* 川の両岸の岩（水流を挟み込む自然な縁取り） */}
      <mesh position={[5.82, 0.3, -0.74]} rotation={[0.2, 0.5, 0.1]}>
        <dodecahedronGeometry args={[0.34, 0]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.9} flatShading />
      </mesh>
      <mesh position={[5.78, 0.3, 0.74]} rotation={[0.4, 0.2, 0.3]}>
        <dodecahedronGeometry args={[0.36, 0]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.9} flatShading />
      </mesh>

      {/* 滝の背後に密着する岩盤の張り出し（滝を支える崖面） */}
      <mesh position={[5.62, -0.95, 0]} rotation={[0, 0, -0.2]}>
        <boxGeometry args={[1.05, 1.65, 1.72]} />
        <meshStandardMaterial color="#854d27" roughness={0.95} flatShading />
      </mesh>
      <mesh position={[5.05, -2.25, 0]} rotation={[0, 0, -0.26]}>
        <boxGeometry args={[1.15, 1.55, 1.56]} />
        <meshStandardMaterial color="#6b3a19" roughness={0.95} flatShading />
      </mesh>

      {/* 島の縁で滑らかに折れ曲がる落ち口カーブ＋白泡 */}
      <mesh position={[6.22, 0.17, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.18, 0.18, 1.18, 12]} />
        <meshStandardMaterial
          color="#7dd3fc"
          emissive="#0ea5e9"
          emissiveIntensity={0.28}
          roughness={0.18}
          transparent
          opacity={0.86}
        />
      </mesh>
      {[-0.42, -0.14, 0.14, 0.42].map((zOff, idx) => (
        <mesh key={idx} position={[6.28, 0.24, zOff]}>
          <sphereGeometry args={[0.16, 8, 8]} />
          <meshStandardMaterial
            color="#f0f9ff"
            roughness={0.45}
            transparent
            opacity={0.88}
          />
        </mesh>
      ))}

      {/* 岩盤の側面に沿って下に流れ落ちる幅広の滝 */}
      <group position={[6.22, 0.14, 0]} rotation={[0, 0, -0.16]}>
        {/* メイン水流（半透明水色・幅広） */}
        <mesh position={[0.04, -2.15, 0]}>
          <boxGeometry args={[0.25, 4.35, 1.16]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0ea5e9"
            emissiveIntensity={0.3}
            roughness={0.12}
            transparent
            opacity={0.76}
          />
        </mesh>

        {/* 外側の明るい水流シマー層 */}
        <mesh position={[0.18, -2.1, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[0.92, 4.22]} />
          <meshBasicMaterial
            color="#bae6fd"
            transparent
            opacity={0.55}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* 流れ落ちる白い泡・水しぶき筋 */}
        {[
          [0.2, -0.3, -0.38],
          [0.21, -1.05, -0.14],
          [0.2, -1.85, 0.18],
          [0.21, -2.65, 0.38],
          [0.2, -3.45, -0.26],
          [0.21, -0.7, 0.32],
          [0.2, -1.5, -0.36],
          [0.21, -2.3, 0.04],
          [0.2, -3.1, 0.24],
          [0.21, -3.85, -0.1],
        ].map(([x, y, z], idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              dropRefs.current[idx] = el;
            }}
            position={[x, y, z]}
          >
            <boxGeometry args={[0.07, 0.48, 0.14]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.86} />
          </mesh>
        ))}

        {/* 滝下の舞い上がる水しぶき・霧の塊 */}
        <group ref={mistRef} position={[0.1, -4.35, 0]}>
          <mesh position={[0, 0, -0.38]}>
            <sphereGeometry args={[0.38, 8, 8]} />
            <meshStandardMaterial color="#f0f9ff" transparent opacity={0.68} />
          </mesh>
          <mesh position={[0.06, 0.1, 0.02]}>
            <sphereGeometry args={[0.44, 8, 8]} />
            <meshStandardMaterial color="#e0f2fe" transparent opacity={0.72} />
          </mesh>
          <mesh position={[-0.04, -0.04, 0.4]}>
            <sphereGeometry args={[0.35, 8, 8]} />
            <meshStandardMaterial color="#bae6fd" transparent opacity={0.64} />
          </mesh>
          <mesh position={[0.2, -0.1, 0.16]}>
            <sphereGeometry args={[0.28, 8, 8]} />
            <meshStandardMaterial color="#ffffff" transparent opacity={0.6} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

// ゆっくり羽根が回転する木製の風車（ウィンドミル）
function WoodenWindmill({ position }: { position: [number, number, number] }) {
  const bladesRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!bladesRef.current) return;
    bladesRef.current.rotation.z -= delta * 0.55;
  });

  return (
    <group position={position} rotation={[0, 0.28, 0]}>
      {/* 石の土台 */}
      <mesh castShadow receiveShadow position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.62, 0.72, 0.28, 10]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.92} />
      </mesh>
      {/* テーパー状の木造・白壁タワー */}
      <mesh castShadow receiveShadow position={[0, 1.15, 0]}>
        <cylinderGeometry args={[0.42, 0.6, 1.78, 10]} />
        <meshStandardMaterial color="#fef3c7" roughness={0.82} />
      </mesh>
      {/* 木の補強帯 */}
      <mesh position={[0, 0.75, 0]}>
        <cylinderGeometry args={[0.54, 0.56, 0.1, 10]} />
        <meshStandardMaterial color="#7c4a21" roughness={0.85} />
      </mesh>
      <mesh position={[0, 1.48, 0]}>
        <cylinderGeometry args={[0.47, 0.49, 0.1, 10]} />
        <meshStandardMaterial color="#7c4a21" roughness={0.85} />
      </mesh>
      {/* 赤い円錐屋根キャップ */}
      <mesh castShadow position={[0, 2.34, 0]}>
        <coneGeometry args={[0.56, 0.62, 10]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.72} />
      </mesh>
      {/* 小さな丸窓＆木のドア */}
      <mesh position={[0, 0.5, 0.55]}>
        <boxGeometry args={[0.26, 0.42, 0.06]} />
        <meshStandardMaterial color="#78350f" roughness={0.85} />
      </mesh>
      <mesh position={[0, 1.15, 0.49]}>
        <boxGeometry args={[0.2, 0.2, 0.05]} />
        <meshStandardMaterial
          color="#fde047"
          emissive="#f59e0b"
          emissiveIntensity={0.35}
        />
      </mesh>

      {/* 回転する4枚羽根 */}
      <group ref={bladesRef} position={[0, 1.76, 0.48]}>
        {/* 中心軸 */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.11, 0.11, 0.2, 10]} />
          <meshStandardMaterial color="#5c280b" roughness={0.8} />
        </mesh>
        {[0, 1, 2, 3].map((idx) => (
          <group key={idx} rotation={[0, 0, (idx * Math.PI) / 2]}>
            {/* 木の骨組みアーム */}
            <mesh castShadow position={[0, 0.66, 0.04]}>
              <boxGeometry args={[0.07, 1.28, 0.05]} />
              <meshStandardMaterial color="#7c4a21" roughness={0.82} />
            </mesh>
            {/* 帆布ブレード */}
            <mesh castShadow position={[0.15, 0.72, 0.05]}>
              <boxGeometry args={[0.26, 0.96, 0.025]} />
              <meshStandardMaterial color="#fffbeb" roughness={0.75} />
            </mesh>
            {/* 帆布の横桟 */}
            <mesh position={[0.15, 0.48, 0.065]}>
              <boxGeometry args={[0.26, 0.04, 0.02]} />
              <meshStandardMaterial color="#92400e" roughness={0.82} />
            </mesh>
            <mesh position={[0.15, 0.92, 0.065]}>
              <boxGeometry args={[0.26, 0.04, 0.02]} />
              <meshStandardMaterial color="#92400e" roughness={0.82} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

// 黄金色の干草ロール（3個積み）＆木製の水飲み桶
function HayBalesAndTrough() {
  return (
    <group>
      {/* 干草ロール（藁の俵：2個＋上に1個積み） */}
      <group position={[-4.25, 0.25, 2.35]} rotation={[0, 0.45, 0]}>
        {[
          { pos: [-0.36, 0.28, 0] as [number, number, number], rotY: 0 },
          { pos: [0.36, 0.28, 0.08] as [number, number, number], rotY: 0.12 },
          { pos: [0, 0.78, 0.03] as [number, number, number], rotY: -0.08 },
        ].map((bale, idx) => (
          <group key={idx} position={bale.pos} rotation={[0, bale.rotY, Math.PI / 2]}>
            <mesh castShadow receiveShadow>
              <cylinderGeometry args={[0.29, 0.29, 0.74, 12]} />
              <meshStandardMaterial color="#eab308" roughness={0.92} />
            </mesh>
            {/* 麻紐バンド2本 */}
            <mesh position={[0, 0.18, 0]}>
              <cylinderGeometry args={[0.3, 0.3, 0.04, 12]} />
              <meshStandardMaterial color="#92400e" roughness={0.9} />
            </mesh>
            <mesh position={[0, -0.18, 0]}>
              <cylinderGeometry args={[0.3, 0.3, 0.04, 12]} />
              <meshStandardMaterial color="#92400e" roughness={0.9} />
            </mesh>
          </group>
        ))}
      </group>

      {/* 水の入った木製水飲み桶・餌箱 */}
      <group position={[-3.05, 0.25, 3.65]} rotation={[0, 0.55, 0]}>
        {/* 桶の底・脚 */}
        <mesh castShadow receiveShadow position={[0, 0.14, 0]}>
          <boxGeometry args={[1.18, 0.12, 0.56]} />
          <meshStandardMaterial color="#653a18" roughness={0.88} />
        </mesh>
        {/* 前後・左右の木枠 */}
        <mesh castShadow position={[0, 0.3, 0.25]}>
          <boxGeometry args={[1.22, 0.28, 0.07]} />
          <meshStandardMaterial color="#8d5a2b" roughness={0.82} />
        </mesh>
        <mesh castShadow position={[0, 0.3, -0.25]}>
          <boxGeometry args={[1.22, 0.28, 0.07]} />
          <meshStandardMaterial color="#8d5a2b" roughness={0.82} />
        </mesh>
        <mesh castShadow position={[-0.57, 0.3, 0]}>
          <boxGeometry args={[0.08, 0.28, 0.52]} />
          <meshStandardMaterial color="#7c4a21" roughness={0.82} />
        </mesh>
        <mesh castShadow position={[0.57, 0.3, 0]}>
          <boxGeometry args={[0.08, 0.28, 0.52]} />
          <meshStandardMaterial color="#7c4a21" roughness={0.82} />
        </mesh>
        {/* 澄んだ水面 */}
        <mesh position={[0, 0.37, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.06, 0.44]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0284c7"
            emissiveIntensity={0.22}
            roughness={0.12}
          />
        </mesh>
      </group>
    </group>
  );
}

// 牧場の小さな木の案内看板 ＋ 切り株＆きのこ
function RanchSignpostAndStump() {
  return (
    <group>
      {/* 入口横の小さな木製案内看板 */}
      <group position={[1.45, 0.25, 4.95]} rotation={[0, -0.35, 0]}>
        <mesh castShadow position={[0, 0.48, 0]}>
          <cylinderGeometry args={[0.06, 0.075, 0.96, 8]} />
          <meshStandardMaterial color="#653a18" roughness={0.88} />
        </mesh>
        <mesh castShadow position={[0.14, 0.74, 0.05]} rotation={[0, 0, 0.05]}>
          <boxGeometry args={[0.66, 0.22, 0.06]} />
          <meshStandardMaterial color="#b07642" roughness={0.8} />
        </mesh>
        <mesh castShadow position={[-0.1, 0.48, 0.05]} rotation={[0, 0, -0.06]}>
          <boxGeometry args={[0.58, 0.2, 0.06]} />
          <meshStandardMaterial color="#c88d55" roughness={0.8} />
        </mesh>
      </group>

      {/* 切り株 ＋ 可愛い赤きのこ */}
      <group position={[-4.65, 0.25, -0.35]}>
        <mesh castShadow receiveShadow position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.3, 0.38, 0.4, 10]} />
          <meshStandardMaterial color="#78350f" roughness={0.92} />
        </mesh>
        {/* 年輪の切り口 */}
        <mesh position={[0, 0.405, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.27, 10]} />
          <meshStandardMaterial color="#fde68a" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.41, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.12, 0.16, 10]} />
          <meshStandardMaterial color="#d97706" roughness={0.85} />
        </mesh>
        {/* 横の赤きのこ */}
        <group position={[0.36, 0, 0.18]}>
          <mesh position={[0, 0.09, 0]}>
            <cylinderGeometry args={[0.045, 0.055, 0.18, 6]} />
            <meshStandardMaterial color="#fef3c7" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.2, 0]}>
            <sphereGeometry args={[0.12, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#ef4444" roughness={0.55} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

// 丸みのある絵本風の木（球体クラスターの葉＋温かみのある幹）
function StorybookTree({
  position,
  scale = 1,
  withFruit = false,
}: {
  position: [number, number, number];
  scale?: number;
  withFruit?: boolean;
}) {
  return (
    <group position={position} scale={scale}>
      {/* 根元と幹 */}
      <mesh castShadow position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.17, 0.25, 0.22, 8]} />
        <meshStandardMaterial color="#653a18" roughness={0.92} />
      </mesh>
      <mesh castShadow position={[0, 0.5, 0]}>
        <cylinderGeometry args={[0.12, 0.18, 0.85, 8]} />
        <meshStandardMaterial color="#7c4a21" roughness={0.9} />
      </mesh>

      {/* 下段の濃い葉クラスター（丸みのある球体の重なり） */}
      <mesh castShadow position={[-0.32, 1.05, 0.18]}>
        <sphereGeometry args={[0.42, 10, 8]} />
        <meshStandardMaterial color="#15803d" roughness={0.82} />
      </mesh>
      <mesh castShadow position={[0.34, 1.02, 0.14]}>
        <sphereGeometry args={[0.4, 10, 8]} />
        <meshStandardMaterial color="#166534" roughness={0.82} />
      </mesh>
      <mesh castShadow position={[0.02, 1.04, -0.3]}>
        <sphereGeometry args={[0.43, 10, 8]} />
        <meshStandardMaterial color="#15803d" roughness={0.82} />
      </mesh>

      {/* 中段の明るい葉クラスター */}
      <mesh castShadow position={[-0.16, 1.38, 0.08]}>
        <sphereGeometry args={[0.45, 10, 8]} />
        <meshStandardMaterial color="#22c55e" roughness={0.78} />
      </mesh>
      <mesh castShadow position={[0.24, 1.35, -0.1]}>
        <sphereGeometry args={[0.4, 10, 8]} />
        <meshStandardMaterial color="#16a34a" roughness={0.8} />
      </mesh>

      {/* 頂上のふんわりハイライト葉 */}
      <mesh castShadow position={[0.02, 1.66, 0.04]}>
        <sphereGeometry args={[0.36, 10, 8]} />
        <meshStandardMaterial color="#4ade80" roughness={0.75} />
      </mesh>

      {/* 絵本風の赤い実ワンポイント */}
      {withFruit && (
        <>
          <mesh position={[-0.44, 1.12, 0.44]}>
            <sphereGeometry args={[0.08, 6, 6]} />
            <meshStandardMaterial color="#f43f5e" roughness={0.45} />
          </mesh>
          <mesh position={[0.42, 1.18, 0.36]}>
            <sphereGeometry args={[0.08, 6, 6]} />
            <meshStandardMaterial color="#fb7185" roughness={0.45} />
          </mesh>
          <mesh position={[0.08, 1.54, 0.38]}>
            <sphereGeometry args={[0.075, 6, 6]} />
            <meshStandardMaterial color="#fde047" roughness={0.45} />
          </mesh>
        </>
      )}
    </group>
  );
}

// ディテール強化した赤い屋根の牧場小屋
function RanchHouse() {
  return (
    <group position={[0.62, 0.58, -3.35]}>
      {/* 石の基礎台座 */}
      <mesh receiveShadow position={[0, 0.08, 0]}>
        <boxGeometry args={[1.56, 0.16, 1.34]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.92} />
      </mesh>

      {/* クリーム色の外壁 */}
      <mesh castShadow receiveShadow position={[0, 0.56, 0]}>
        <boxGeometry args={[1.44, 0.84, 1.2]} />
        <meshStandardMaterial color="#fef3c7" roughness={0.82} />
      </mesh>

      {/* 四隅の木製柱フレーム */}
      {[
        [-0.71, 0.56, 0.59],
        [0.71, 0.56, 0.59],
        [-0.71, 0.56, -0.59],
        [0.71, 0.56, -0.59],
      ].map(([x, y, z], idx) => (
        <mesh key={idx} castShadow position={[x, y, z]}>
          <boxGeometry args={[0.09, 0.86, 0.09]} />
          <meshStandardMaterial color="#78350f" roughness={0.85} />
        </mesh>
      ))}

      {/* 白い屋根の縁取り（軒先トリム） */}
      <mesh castShadow position={[0, 0.99, 0]}>
        <boxGeometry args={[1.66, 0.08, 1.42]} />
        <meshStandardMaterial color="#fffbeb" roughness={0.7} />
      </mesh>

      {/* 赤い屋根本体 */}
      <mesh castShadow position={[0, 1.38, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[1.24, 0.78, 4]} />
        <meshStandardMaterial color="#dc2626" roughness={0.68} />
      </mesh>
      {/* 屋根頂上の飾りキャップ */}
      <mesh position={[0, 1.77, 0]}>
        <sphereGeometry args={[0.1, 8, 8]} />
        <meshStandardMaterial color="#facc15" roughness={0.4} />
      </mesh>

      {/* レンガ煙突 ＋ 笠石 */}
      <mesh castShadow position={[0.42, 1.46, -0.22]}>
        <boxGeometry args={[0.22, 0.54, 0.22]} />
        <meshStandardMaterial color="#9a3412" roughness={0.88} />
      </mesh>
      <mesh castShadow position={[0.42, 1.75, -0.22]}>
        <boxGeometry args={[0.28, 0.06, 0.28]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
      </mesh>

      {/* 木の扉 ＋ 白い扉枠 ＋ 金色のドアノブ */}
      <group position={[0, 0.44, 0.61]}>
        <mesh position={[0, 0.02, -0.01]}>
          <boxGeometry args={[0.46, 0.66, 0.04]} />
          <meshStandardMaterial color="#fffbeb" roughness={0.75} />
        </mesh>
        <mesh position={[0, 0, 0.01]}>
          <boxGeometry args={[0.38, 0.6, 0.05]} />
          <meshStandardMaterial color="#78350f" roughness={0.82} />
        </mesh>
        {/* 扉の横桟 */}
        <mesh position={[0, 0.14, 0.04]}>
          <boxGeometry args={[0.34, 0.05, 0.02]} />
          <meshStandardMaterial color="#5c280b" roughness={0.85} />
        </mesh>
        <mesh position={[0, -0.14, 0.04]}>
          <boxGeometry args={[0.34, 0.05, 0.02]} />
          <meshStandardMaterial color="#5c280b" roughness={0.85} />
        </mesh>
        {/* ドアノブ */}
        <mesh position={[0.12, 0, 0.055]}>
          <sphereGeometry args={[0.035, 8, 8]} />
          <meshStandardMaterial color="#facc15" metalness={0.4} roughness={0.3} />
        </mesh>
      </group>

      {/* 白い窓枠＆十字桟付きの暖かい窓（左右2つ） */}
      {[-0.45, 0.45].map((xPos, idx) => (
        <group key={idx} position={[xPos, 0.56, 0.61]}>
          {/* 白い外枠 */}
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.3, 0.3, 0.04]} />
            <meshStandardMaterial color="#ffffff" roughness={0.65} />
          </mesh>
          {/* 暖かい明かりのガラス */}
          <mesh position={[0, 0, 0.015]}>
            <boxGeometry args={[0.23, 0.23, 0.03]} />
            <meshStandardMaterial
              color="#fde047"
              emissive="#f59e0b"
              emissiveIntensity={0.5}
            />
          </mesh>
          {/* 十字の白い格子桟 */}
          <mesh position={[0, 0, 0.035]}>
            <boxGeometry args={[0.25, 0.03, 0.02]} />
            <meshStandardMaterial color="#ffffff" roughness={0.65} />
          </mesh>
          <mesh position={[0, 0, 0.035]}>
            <boxGeometry args={[0.03, 0.25, 0.02]} />
            <meshStandardMaterial color="#ffffff" roughness={0.65} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function FloatingIslandEnvironment() {
  // 拡大した島の外周（半径5.82）に沿って杭と横木を正確に繋ぐ木柵
  const { fencePosts, fenceRails } = useMemo(() => {
    const count = 26;
    const radius = 5.82;
    const activeIndices = new Set<number>();
    const posts: { idx: number; pos: [number, number, number]; angle: number }[] = [];

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      // 前面入口（1.34〜1.80）と滝の落ち口（0.36〜0.78）は柵を空ける
      if ((a > 1.34 && a < 1.8) || (a > 0.36 && a < 0.78)) continue;
      activeIndices.add(i);
      posts.push({
        idx: i,
        pos: [Math.cos(a) * radius, 0.48, Math.sin(a) * radius],
        angle: -a,
      });
    }

    const rails: {
      key: string;
      mid: [number, number, number];
      length: number;
      rotY: number;
    }[] = [];

    for (const p of posts) {
      const nextIdx = (p.idx + 1) % count;
      if (!activeIndices.has(nextIdx)) continue;
      const a1 = (p.idx / count) * Math.PI * 2;
      const a2 = (nextIdx / count) * Math.PI * 2;
      const x1 = Math.cos(a1) * radius;
      const z1 = Math.sin(a1) * radius;
      const x2 = Math.cos(a2) * radius;
      const z2 = Math.sin(a2) * radius;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const length = Math.hypot(dx, dz);
      rails.push({
        key: `${p.idx}-${nextIdx}`,
        mid: [(x1 + x2) / 2, 0.48, (z1 + z2) / 2],
        length,
        rotY: -Math.atan2(dz, dx),
      });
    }

    return { fencePosts: posts, fenceRails: rails };
  }, []);

  const trees: { pos: [number, number, number]; scale: number; withFruit?: boolean }[] = [
    { pos: [-4.55, 0.24, -2.35], scale: 1.22, withFruit: true },
    { pos: [4.45, 0.24, -2.25], scale: 1.15 },
    { pos: [-4.45, 0.24, 1.05], scale: 0.96 },
    { pos: [-2.85, 0.42, -3.95], scale: 1.05 },
    { pos: [2.95, 0.38, -3.85], scale: 0.95, withFruit: true },
    { pos: [4.25, 0.24, -0.55], scale: 0.88 },
  ];

  // カラフルな花畑パッチ＆クローバー（赤・黄・白・ピンク）
  const flowerPatches: {
    center: [number, number, number];
    blossoms: { off: [number, number]; color: string }[];
  }[] = [
    {
      center: [-3.3, 0.26, 0.35],
      blossoms: [
        { off: [-0.22, 0.1], color: '#f43f5e' },
        { off: [0.12, -0.14], color: '#fde047' },
        { off: [0.24, 0.16], color: '#ffffff' },
        { off: [-0.04, 0.22], color: '#f472b6' },
      ],
    },
    {
      center: [1.15, 0.26, 2.35],
      blossoms: [
        { off: [-0.2, -0.08], color: '#fde047' },
        { off: [0.15, 0.12], color: '#f43f5e' },
        { off: [-0.02, 0.2], color: '#ffffff' },
      ],
    },
    {
      center: [3.25, 0.26, -0.65],
      blossoms: [
        { off: [-0.18, 0.12], color: '#fb923c' },
        { off: [0.16, -0.1], color: '#ffffff' },
        { off: [0.05, 0.18], color: '#fde047' },
      ],
    },
    {
      center: [-1.45, 0.26, 3.85],
      blossoms: [
        { off: [-0.22, -0.05], color: '#c084fc' },
        { off: [0.1, 0.14], color: '#f43f5e' },
        { off: [0.24, -0.14], color: '#fde047' },
        { off: [-0.08, 0.2], color: '#ffffff' },
      ],
    },
    {
      center: [-1.95, 0.26, -1.95],
      blossoms: [
        { off: [-0.16, 0.1], color: '#f472b6' },
        { off: [0.18, -0.08], color: '#fde047' },
        { off: [0.02, -0.2], color: '#ffffff' },
      ],
    },
    {
      center: [2.35, 0.26, 3.65],
      blossoms: [
        { off: [-0.15, 0.1], color: '#f43f5e' },
        { off: [0.16, 0.08], color: '#ffffff' },
        { off: [0.0, -0.16], color: '#fde047' },
      ],
    },
  ];

  return (
    <group>
      {/* 拡大したベース草原プレート（半径 6.25） */}
      <mesh receiveShadow position={[0, 0, 0]}>
        <cylinderGeometry args={[6.25, 6.08, 0.48, 32]} />
        <meshStandardMaterial color="#4ade80" roughness={0.85} />
      </mesh>
      {/* 内側の広々とした明るい芝生 */}
      <mesh receiveShadow position={[0, 0.05, 0.1]}>
        <cylinderGeometry args={[5.05, 5.05, 0.4, 28]} />
        <meshStandardMaterial color="#86efac" roughness={0.88} />
      </mesh>
      {/* 奥の小丘（牧場小屋＆風車エリア） */}
      <mesh receiveShadow position={[0.05, 0.3, -3.15]}>
        <cylinderGeometry args={[2.75, 3.35, 0.58, 22]} />
        <meshStandardMaterial color="#22c55e" roughness={0.88} />
      </mesh>

      {/* ================================================= */}
      {/* どっしりした多層岩盤・逆円錐シルエット（r=6.08と密着） */}
      {/* ================================================= */}
      {/* 第1層：赤茶の表土岩盤 */}
      <mesh position={[0, -0.78, 0]} rotation={[0, 0.15, 0]}>
        <cylinderGeometry args={[6.1, 5.05, 1.08, 16]} />
        <meshStandardMaterial color="#9c5c2e" roughness={0.95} flatShading />
      </mesh>
      {/* 第2層：中段のどっしりした茶色岩盤 */}
      <mesh position={[0, -1.94, 0]} rotation={[0, 0.55, 0]}>
        <cylinderGeometry args={[5.1, 3.35, 1.28, 13]} />
        <meshStandardMaterial color="#7c4620" roughness={0.95} flatShading />
      </mesh>
      {/* 第3層：下段のこげ茶岩盤 */}
      <mesh position={[0, -3.14, 0]} rotation={[0, 0.92, 0]}>
        <cylinderGeometry args={[3.4, 1.65, 1.18, 10]} />
        <meshStandardMaterial color="#613416" roughness={0.95} flatShading />
      </mesh>
      {/* 第4層：逆円錐の岩盤先端（下向きに尖る底面） */}
      <mesh position={[0, -4.38, 0]} rotation={[Math.PI, 0.4, 0]}>
        <coneGeometry args={[1.7, 1.4, 7]} />
        <meshStandardMaterial color="#4b260f" roughness={0.95} flatShading />
      </mesh>

      {/* 岩盤側面のゴツゴツした多面体岩塊群 */}
      {[
        { pos: [-3.65, -1.25, 2.85] as [number, number, number], r: 1.35, c: '#854d27' },
        { pos: [1.85, -1.35, 4.15] as [number, number, number], r: 1.25, c: '#7c4620' },
        { pos: [-2.05, -2.55, 2.45] as [number, number, number], r: 1.25, c: '#6b3a19' },
        { pos: [2.95, -2.25, -2.25] as [number, number, number], r: 1.32, c: '#6b3a19' },
        { pos: [-3.35, -1.75, -2.55] as [number, number, number], r: 1.38, c: '#78350f' },
        { pos: [0.55, -3.05, 1.95] as [number, number, number], r: 1.1, c: '#5a2e12' },
        { pos: [-1.15, -3.35, -1.55] as [number, number, number], r: 1.05, c: '#5a2e12' },
        { pos: [3.85, -1.15, -0.85] as [number, number, number], r: 1.18, c: '#854d27' },
      ].map((rock, idx) => (
        <mesh
          key={idx}
          position={rock.pos}
          rotation={[idx * 0.4, idx * 0.7, idx * 0.25]}
        >
          <dodecahedronGeometry args={[rock.r, 0]} />
          <meshStandardMaterial color={rock.c} roughness={0.95} flatShading />
        </mesh>
      ))}

      {/* 周囲に浮かぶ小さなミニ浮遊岩島 */}
      <group position={[-7.35, -0.75, -1.35]}>
        <mesh>
          <dodecahedronGeometry args={[0.68, 0]} />
          <meshStandardMaterial color="#78350f" roughness={0.95} flatShading />
        </mesh>
        <mesh position={[0, 0.44, 0]}>
          <cylinderGeometry args={[0.56, 0.46, 0.18, 8]} />
          <meshStandardMaterial color="#4ade80" roughness={0.85} />
        </mesh>
      </group>
      <group position={[7.45, -0.55, -1.65]}>
        <mesh>
          <dodecahedronGeometry args={[0.56, 0]} />
          <meshStandardMaterial color="#92400e" roughness={0.95} flatShading />
        </mesh>
        <mesh position={[0, 0.36, 0]}>
          <cylinderGeometry args={[0.45, 0.38, 0.16, 8]} />
          <meshStandardMaterial color="#4ade80" roughness={0.85} />
        </mesh>
      </group>
      <mesh position={[-4.55, -3.15, 2.75]} rotation={[0.5, 0.3, 0.1]}>
        <dodecahedronGeometry args={[0.45, 0]} />
        <meshStandardMaterial color="#6b3410" roughness={0.95} flatShading />
      </mesh>

      {/* 赤い屋根の牧場小屋 ＋ 回転する木製の風車 */}
      <RanchHouse />
      <WoodenWindmill position={[-1.55, 0.58, -3.25]} />

      {/* 干草ロール＆木製水飲み桶 */}
      <HayBalesAndTrough />

      {/* 木の案内看板＆切り株 */}
      <RanchSignpostAndStump />

      {/* 池 ＋ 島の縁から岩盤沿いに流れ落ちる幅広の3D滝 */}
      <PondAndWaterfall />

      {/* 牧場小屋の玄関から広場・入口へ続く飛び石＆砂利道 */}
      {[
        { pos: [0.62, 0.255, -1.95] as [number, number, number], r: 0.3 },
        { pos: [0.48, 0.255, -1.15] as [number, number, number], r: 0.34 },
        { pos: [0.32, 0.255, -0.25] as [number, number, number], r: 0.32 },
        { pos: [0.18, 0.255, 0.65] as [number, number, number], r: 0.36 },
        { pos: [0.08, 0.255, 1.55] as [number, number, number], r: 0.32 },
        { pos: [0.04, 0.255, 2.55] as [number, number, number], r: 0.35 },
        { pos: [0.02, 0.255, 3.55] as [number, number, number], r: 0.33 },
        { pos: [0.0, 0.255, 4.55] as [number, number, number], r: 0.38 },
        { pos: [0.0, 0.255, 5.45] as [number, number, number], r: 0.32 },
      ].map((stone, idx) => (
        <group key={idx} position={stone.pos}>
          <mesh rotation={[-Math.PI / 2, 0, idx * 0.6]}>
            <circleGeometry args={[stone.r, 10]} />
            <meshStandardMaterial color="#e7e5e4" roughness={0.92} />
          </mesh>
          <mesh
            position={[stone.r * 0.9, -0.002, 0.14]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[0.1, 6]} />
            <meshStandardMaterial color="#d6d3d1" roughness={0.95} />
          </mesh>
        </group>
      ))}

      {/* 島の外周に沿ってぐるっと綺麗に並ぶ木柵（杭＋接続横木） */}
      {fencePosts.map((item) => (
        <mesh
          key={`post-${item.idx}`}
          castShadow
          position={item.pos}
          rotation={[0, item.angle, 0]}
        >
          <boxGeometry args={[0.16, 0.58, 0.16]} />
          <meshStandardMaterial color="#7c4a21" roughness={0.82} />
        </mesh>
      ))}
      {fenceRails.map((rail) => (
        <group
          key={`rail-${rail.key}`}
          position={rail.mid}
          rotation={[0, rail.rotY, 0]}
        >
          <mesh castShadow position={[0, 0.14, 0]}>
            <boxGeometry args={[rail.length + 0.05, 0.085, 0.065]} />
            <meshStandardMaterial color="#b07642" roughness={0.78} />
          </mesh>
          <mesh castShadow position={[0, -0.07, 0]}>
            <boxGeometry args={[rail.length + 0.05, 0.085, 0.065]} />
            <meshStandardMaterial color="#9c6332" roughness={0.78} />
          </mesh>
        </group>
      ))}

      {/* カラフルな花畑パッチ＆クローバー */}
      {flowerPatches.map((patch, idx) => (
        <group key={idx} position={patch.center}>
          {/* クローバーの緑パッチ */}
          <mesh rotation={[-Math.PI / 2, 0, idx * 0.7]} position={[0, 0.005, 0]}>
            <circleGeometry args={[0.45, 9]} />
            <meshStandardMaterial color="#16a34a" roughness={0.9} />
          </mesh>
          {patch.blossoms.map((b, bIdx) => (
            <group key={bIdx} position={[b.off[0], 0.08, b.off[1]]}>
              <mesh>
                <sphereGeometry args={[0.095, 7, 7]} />
                <meshStandardMaterial color={b.color} roughness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      ))}

      {/* 丸みのある絵本風の木々 */}
      {trees.map((tree, idx) => (
        <StorybookTree
          key={idx}
          position={tree.pos}
          scale={tree.scale}
          withFruit={tree.withFruit}
        />
      ))}
    </group>
  );
}

// 浮遊島全体（島＋モンスター）をゆっくり上下に浮遊させるリグ
function FloatingIslandRig({
  monsters,
  selectedId,
  activeSpeech,
  onNextSpeech,
  onSelectMonster,
}: {
  monsters: RanchMonster[];
  selectedId: string;
  activeSpeech?: RanchWordItem | null;
  onNextSpeech?: () => void;
  onSelectMonster: (id: string) => void;
}) {
  const islandRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!islandRef.current) return;
    islandRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.85) * 0.16;
  });

  return (
    <group ref={islandRef}>
      <FloatingIslandEnvironment />
      <FloatingSkyParticles />
      {monsters.slice(0, ISLAND_POSITIONS.length).map((monster, idx) => (
        <RanchMonsterActor
          key={monster.id}
          monster={monster}
          basePosition={ISLAND_POSITIONS[idx]}
          selected={monster.id === selectedId}
          index={idx}
          activeSpeech={monster.id === selectedId ? activeSpeech : null}
          onNextSpeech={onNextSpeech}
          onSelect={() => onSelectMonster(monster.id)}
        />
      ))}
    </group>
  );
}

export const RanchDioramaScene = React.memo(function RanchDioramaScene({
  monsters,
  selectedId,
  activeSpeech,
  onNextSpeech,
  onSelectMonster,
}: {
  monsters: RanchMonster[];
  selectedId: string;
  activeSpeech?: RanchWordItem | null;
  onNextSpeech?: () => void;
  onSelectMonster: (id: string) => void;
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.25]}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      style={{ background: 'transparent' }}
      camera={{ position: [1.4, 5.8, 16.6], fov: 39 }}
    >
      <fog attach="fog" args={['#bae6fd', 24, 46]} />

      <hemisphereLight args={['#e0f2fe', '#22c55e', 0.74]} />
      <ambientLight intensity={0.7} />
      <directionalLight
        castShadow
        position={[7, 11, 8]}
        intensity={1.34}
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
      />

      {/* 独立してゆっくり漂う大小の白い雲 */}
      <DriftingClouds />

      {/* 拡大した浮遊島本体＋風車・滝・牧場小道具＋モンスター群 */}
      <FloatingIslandRig
        monsters={monsters}
        selectedId={selectedId}
        activeSpeech={activeSpeech}
        onNextSpeech={onNextSpeech}
        onSelectMonster={onSelectMonster}
      />

      <OrbitControls
        target={[0, -0.7, 0]}
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        minDistance={8.0}
        maxDistance={23}
        maxPolarAngle={Math.PI / 1.85}
      />
    </Canvas>
  );
});
