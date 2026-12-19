'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Billboard, OrbitControls, useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getBossAssetUrls } from '@/lib/bossAssets';
import { CHIBI_MODELS } from './bossModels';
import { FittedGlb } from './GlbModel';
import { PondAndWaterfall, POND_BASIN_RADIUS, POND_CENTER_LOCAL_X, WATERFALL_ANGLE } from './RanchPondWaterfall';
import { RANCH_MODELS, WINDMILL_HUB } from './ranchModels';
import type { GlbModelSpec } from './bossModels';
import type { RanchFoodType } from '@/lib/ranchFood';
import { BossStyle, RanchMonster, RanchMotion, RanchWordItem } from '@/types';

export interface RanchFeedingEffect {
  monsterId: string;
  foodType: RanchFoodType;
  timestamp: number;
}

const preloadedGlbUrls = new Set<string>();

/** 指定された牧場用 .glb を重複なく drei の GLTF キャッシュへ先読みする */
export function preloadRanchGlbs(urls?: readonly string[]): void {
  const targets =
    urls && urls.length > 0
      ? urls
      : Array.from(
          new Set([
            ...Object.values(RANCH_MODELS).map((spec) => spec.url),
            ...Object.values(CHIBI_MODELS)
              .filter((spec): spec is GlbModelSpec => Boolean(spec))
              .map((spec) => spec.url),
          ])
        );
  for (const url of targets) {
    if (preloadedGlbUrls.has(url)) continue;
    preloadedGlbUrls.add(url);
    useGLTF.preload(url);
  }
}

const ISLAND_POSITIONS: [number, number, number][] = [
  [-2.95, 0.25, 1.55],
  [2.35, 0.25, 1.45],
  [-1.75, 0.25, -0.85],
  [2.65, 0.25, -0.95],
  [-0.15, 0.25, 3.15],
];

// 木柵（r=6.68）および奥の納屋・風車・池の内側に収める牧草地クランプ
const PASTURE_MAX_RADIUS = 5.45;
const PASTURE_MIN_Z = -2.25;

// 牧場でのゆるキャラ表示倍率（他画面の CHIBI_MODELS には影響させず牧場のみ縮小）
const RANCH_CHIBI_SCALE = 0.8;
const NAMEPLATE_Y = 1.6;
const SPEECH_BUBBLE_Y = 2.42;

function clampToPasture(x: number, z: number): [number, number] {
  let cx = x;
  let cz = Math.max(PASTURE_MIN_Z, z);
  const dist = Math.hypot(cx, cz);
  if (dist > PASTURE_MAX_RADIUS) {
    const ratio = PASTURE_MAX_RADIUS / dist;
    cx *= ratio;
    cz *= ratio;
    if (cz < PASTURE_MIN_Z) {
      cz = PASTURE_MIN_Z;
      const maxX = Math.sqrt(
        Math.max(0, PASTURE_MAX_RADIUS * PASTURE_MAX_RADIUS - cz * cz)
      );
      cx = THREE.MathUtils.clamp(cx, -maxX, maxX);
    }
  }
  return [cx, cz];
}

// 事前透過済みゆるキャラ画像を 3D ビルボードとして描画（3D モデルが読み込めないときの予備）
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

const RAMPAGE_TINT = new THREE.Color('#ff9a9a');
const _chibiWorldPos = new THREE.Vector3();

function lerpAngle(current: number, target: number, alpha: number): number {
  const twoPi = Math.PI * 2;
  const diff = ((((target - current + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  return current + diff * alpha;
}

// ゆるキャラの 3D モデル（public/models/chibi_*.glb）。歩行中は進行方向、クリック時や待機時はカメラの方を向く
function ChibiModel3D({
  style,
  state,
  facingYawRef,
}: {
  style: BossStyle;
  state: RanchMotion;
  facingYawRef: React.MutableRefObject<number | null>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const hasInitializedYawRef = useRef(false);
  const appliedStateRef = useRef<RanchMotion | null>(null);
  const appliedChildRef = useRef<THREE.Object3D | null>(null);
  const spec = CHIBI_MODELS[style];

  useFrame(({ camera }, delta) => {
    const g = groupRef.current;
    if (!g) return;
    // 横回転だけで進行方向またはカメラの方を向く（モデルの顔は +Z）
    const world = g.getWorldPosition(_chibiWorldPos);
    const targetYaw =
      facingYawRef.current !== null
        ? facingYawRef.current
        : Math.atan2(camera.position.x - world.x, camera.position.z - world.z);
    if (!hasInitializedYawRef.current) {
      g.rotation.y = targetYaw;
      hasInitializedYawRef.current = true;
    } else {
      g.rotation.y = lerpAngle(g.rotation.y, targetYaw, Math.min(1, delta * 9));
    }

    // 状態に合わせた色・透明度（モデルの読み込み完了時・状態変化時だけ適用し、毎フレームの traverse を避ける）
    const firstChild = g.children[0] ?? null;
    if (!firstChild) return;
    if (appliedStateRef.current === state && appliedChildRef.current === firstChild) return;
    appliedStateRef.current = state;
    appliedChildRef.current = firstChild;
    const isGone = state === 'gone';
    const isRampage = state === 'rampage';
    g.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const mat = m as THREE.MeshStandardMaterial;
        mat.transparent = isGone;
        mat.opacity = isGone ? 0.36 : 1;
        mat.depthWrite = !isGone;
        if (mat.color) {
          // 元の色を覚えておき、暴走中だけ赤みを掛ける
          if (!mat.userData.baseColor) mat.userData.baseColor = mat.color.clone();
          mat.color.copy(mat.userData.baseColor as THREE.Color);
          if (isRampage) mat.color.multiply(RAMPAGE_TINT);
        }
        mat.needsUpdate = true;
      });
    });
  });

  const fallback = (
    <Suspense fallback={null}>
      <ChibiSpritePlane style={style} state={state} />
    </Suspense>
  );

  if (!spec) return fallback;

  return (
    <group ref={groupRef}>
      <FittedGlb spec={spec} fallback={fallback} />
    </group>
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
    <Billboard follow position={[0, NAMEPLATE_Y, 0]}>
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
      ctx.fillText(`【${speech.word}】`, cx, pad + 34, boxW - 44);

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
    <Billboard follow position={[0, SPEECH_BUBBLE_Y, 0]}>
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

// 脱走中の置き手紙用ラベル（React 19 と Html の競合を避ける視認性の高い 3D ビルボード）
function EscapeLetterLabelBillboard({
  monsterName,
  onClick,
}: {
  monsterName: string;
  onClick: () => void;
}) {
  const { gl } = useThree();
  const label = `✉️ ${monsterName}の置き手紙（クリック）`;

  const texture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const w = 640;
    const h = 104;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const pad = 8;
      const r = 24;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, r);
      } else {
        ctx.rect(pad, pad, w - pad * 2, h - pad * 2);
      }
      ctx.fillStyle = '#fff9ec';
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#dc2626';
      ctx.stroke();

      // 内側のゴールド飾り線
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(pad + 6, pad + 6, w - (pad + 6) * 2, h - (pad + 6) * 2, r - 5);
      } else {
        ctx.rect(pad + 6, pad + 6, w - (pad + 6) * 2, h - (pad + 6) * 2);
      }
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#eab308';
      ctx.stroke();

      ctx.fillStyle = '#7f1d1d';
      ctx.font = '900 32px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, w / 2, h / 2 + 2, w - 44);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [label]);

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  if (!texture) return null;

  return (
    <Billboard follow position={[0, 1.52, 0]}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          gl.domElement.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          gl.domElement.style.cursor = 'auto';
        }}
      >
        <planeGeometry args={[2.75, 0.46]} />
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

// 脱走中（state === 'gone'）のキャラ跡地：キャラ本体を完全に消し、置き手紙＆柵外への足跡を配置
function EscapeLetterSpot({
  monster,
  basePosition,
  selected,
  index,
  onSelect,
  onOpenEscapeLetter,
}: {
  monster: RanchMonster;
  basePosition: [number, number, number];
  selected: boolean;
  index: number;
  onSelect: () => void;
  onOpenEscapeLetter?: (monsterId: string) => void;
}) {
  const { gl } = useThree();
  const envelopeRef = useRef<THREE.Group>(null);
  const glowMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  // 置き手紙から木柵（島の外周）へ向かう方向と4歩分の足跡座標を算出
  const footprints = useMemo(() => {
    const [bx, , bz] = basePosition;
    const len = Math.hypot(bx, bz);
    const dirX = len > 0.2 ? bx / len : 0;
    const dirZ = len > 0.2 ? bz / len : 1;
    // 左右のオフセット用直交ベクトル
    const perpX = -dirZ;
    const perpZ = dirX;
    const yaw = Math.atan2(dirX, dirZ);

    return [0, 1, 2, 3].map((step) => {
      const dist = 0.62 + step * 0.64;
      const side = step % 2 === 0 ? 0.16 : -0.16;
      return {
        x: dirX * dist + perpX * side,
        z: dirZ * dist + perpZ * side,
        rotY: yaw,
        opacity: 0.85 - step * 0.12,
      };
    });
  }, [basePosition]);

  useEffect(() => {
    return () => {
      gl.domElement.style.cursor = 'auto';
    };
  }, [gl]);

  useFrame((state) => {
    const t = state.clock.elapsedTime + index * 1.1;
    if (envelopeRef.current) {
      envelopeRef.current.position.y = 0.58 + Math.sin(t * 2.6) * 0.12;
      envelopeRef.current.rotation.y = Math.sin(t * 1.15) * 0.35;
      envelopeRef.current.rotation.z = Math.sin(t * 2.1) * 0.06;
    }
    if (glowMatRef.current) {
      glowMatRef.current.emissiveIntensity = 0.22 + (Math.sin(t * 3.4) * 0.5 + 0.5) * 0.28;
    }
    if (ringRef.current) {
      const s = 1 + Math.sin(t * 2.8) * 0.08;
      ringRef.current.scale.set(s, s, 1);
    }
  });

  const handleOpen = useCallback(() => {
    onSelect();
    onOpenEscapeLetter?.(monster.id);
  }, [monster.id, onOpenEscapeLetter, onSelect]);

  return (
    <group position={basePosition}>
      {/* 足元の控えめな光輪（クリック可能な目印） */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.42, 0.58, 24]} />
        <meshBasicMaterial
          color={selected ? '#facc15' : '#fda4af'}
          transparent
          opacity={0.78}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.38, 18]} />
        <meshBasicMaterial color="#0b2914" transparent opacity={0.24} />
      </mesh>

      {/* 🐾 牧場の外周（木柵の方向）へ向かって点々と続く足跡（4歩分） */}
      {footprints.map((fp, idx) => (
        <group
          key={idx}
          position={[fp.x, 0.028, fp.z]}
          rotation={[0, fp.rotY, 0]}
        >
          {/* メイン肉球パッド */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[1, 1.25, 1]}>
            <circleGeometry args={[0.11, 10]} />
            <meshStandardMaterial
              color="#4a270d"
              roughness={0.95}
              transparent
              opacity={fp.opacity}
            />
          </mesh>
          {/* つま先側の小さな指球3つ */}
          {[
            [-0.085, 0.13],
            [0, 0.165],
            [0.085, 0.13],
          ].map(([ox, oz], toeIdx) => (
            <mesh
              key={toeIdx}
              rotation={[-Math.PI / 2, 0, 0]}
              position={[ox, 0.002, oz]}
            >
              <circleGeometry args={[0.042, 8]} />
              <meshStandardMaterial
                color="#5c3314"
                roughness={0.95}
                transparent
                opacity={fp.opacity}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* ✉️ 浮遊する立体封筒＆赤い封蝋スタンプ */}
      <group
        ref={envelopeRef}
        position={[0, 0.58, 0]}
        onClick={(e) => {
          e.stopPropagation();
          handleOpen();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          gl.domElement.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          gl.domElement.style.cursor = 'auto';
        }}
      >
        {/* 封筒本体（温かみのあるアイボリー＋控えめな発光） */}
        <mesh castShadow>
          <boxGeometry args={[0.76, 0.5, 0.075]} />
          <meshStandardMaterial
            ref={glowMatRef}
            color="#fffbeb"
            emissive="#fef08a"
            emissiveIntensity={0.28}
            roughness={0.55}
          />
        </mesh>

        {/* 封筒の縁取りライン */}
        <mesh position={[0, 0, -0.002]}>
          <boxGeometry args={[0.8, 0.54, 0.05]} />
          <meshStandardMaterial color="#d4a64a" roughness={0.65} />
        </mesh>

        {/* 封筒のフラップ（V字の折り目ライン 前面・背面） */}
        {[0.042, -0.042].map((zOff, sideIdx) => (
          <group key={sideIdx} position={[0, 0, zOff]}>
            <mesh position={[-0.19, 0.08, 0]} rotation={[0, 0, -0.58]}>
              <boxGeometry args={[0.45, 0.025, 0.012]} />
              <meshStandardMaterial color="#b48942" roughness={0.7} />
            </mesh>
            <mesh position={[0.19, 0.08, 0]} rotation={[0, 0, 0.58]}>
              <boxGeometry args={[0.45, 0.025, 0.012]} />
              <meshStandardMaterial color="#b48942" roughness={0.7} />
            </mesh>
            {/* 赤い封蝋スタンプ */}
            <mesh
              position={[0, -0.02, sideIdx === 0 ? 0.012 : -0.012]}
              rotation={[Math.PI / 2, 0, 0]}
            >
              <cylinderGeometry args={[0.105, 0.115, 0.032, 16]} />
              <meshStandardMaterial
                color="#dc2626"
                emissive="#ef4444"
                emissiveIntensity={0.45}
                roughness={0.35}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* 視認性の高いクリック誘導ラベル */}
      <EscapeLetterLabelBillboard
        monsterName={monster.name}
        onClick={handleOpen}
      />
    </group>
  );
}

// なつき度MAX（leitnerBox >= 5）で頭上に装着される「👑 黄金の王冠」
function GoldenCrown3D() {
  const crownRef = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (!crownRef.current) return;
    crownRef.current.rotation.y += delta * 0.65;
    crownRef.current.position.y =
      1.62 + Math.sin(state.clock.elapsedTime * 3.0) * 0.03;
  });

  return (
    <group ref={crownRef} position={[0, 1.62, 0]}>
      {/* 金色のベースリング */}
      <mesh castShadow>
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
            <mesh castShadow>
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

// えさをあげたときの3D「もぐもぐ演出」（落下するえさメッシュ＋舞い上がるハート＆星）
function FeedingEffect3D({ effect }: { effect: RanchFeedingEffect }) {
  const rootRef = useRef<THREE.Group>(null);
  const foodRef = useRef<THREE.Group>(null);
  const particleRefs = useRef<(THREE.Mesh | null)[]>([]);

  const particles = useMemo(
    () =>
      Array.from({ length: 8 }, (_, idx) => {
        const angle = (idx * Math.PI * 2) / 8;
        return {
          angle,
          radius: 0.48 + (idx % 2) * 0.24,
          isHeart: idx % 2 === 0,
          speed: 0.85 + (idx % 3) * 0.18,
          delay: (idx % 4) * 0.05,
        };
      }),
    []
  );

  useFrame(() => {
    const root = rootRef.current;
    if (!root) return;
    const elapsedMs = Date.now() - effect.timestamp;
    const progress = elapsedMs / 2500;
    if (progress < 0 || progress >= 1) {
      root.visible = false;
      return;
    }
    root.visible = true;

    // 1. 落下してキャラに吸い込まれるえさメッシュ（0 〜 0.38）
    if (foodRef.current) {
      if (progress < 0.38) {
        foodRef.current.visible = true;
        const fallT = progress / 0.38;
        foodRef.current.position.y = THREE.MathUtils.lerp(2.45, 0.72, fallT * fallT);
        foodRef.current.rotation.y = fallT * Math.PI * 2.2;
        const s =
          fallT > 0.72
            ? THREE.MathUtils.lerp(1, 0.05, (fallT - 0.72) / 0.28)
            : 1;
        foodRef.current.scale.setScalar(s);
      } else {
        foodRef.current.visible = false;
      }
    }

    // 2. 周囲に舞い上がるピンクハート＆金色星パーティクル（0.22 〜 1.0）
    particleRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const p = particles[idx];
      const localP = (progress - 0.22 - p.delay) / 0.72;
      if (localP <= 0 || localP >= 1) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      const spread = p.radius * (0.65 + localP * 0.85);
      const a = p.angle + localP * 2.2;
      mesh.position.set(
        Math.cos(a) * spread,
        0.65 + localP * 1.85 * p.speed,
        Math.sin(a) * spread
      );
      mesh.rotation.y = localP * 5;
      const scalePop =
        localP < 0.2
          ? localP / 0.2
          : localP > 0.75
          ? (1 - localP) / 0.25
          : 1;
      mesh.scale.setScalar(Math.max(0.01, scalePop));
    });
  });

  return (
    <group ref={rootRef} visible={false}>
      {/* 落ちてくるえさ3Dメッシュ */}
      <group ref={foodRef} position={[0, 2.45, 0]}>
        {effect.foodType === 'apple' && (
          <group>
            <mesh castShadow>
              <sphereGeometry args={[0.24, 12, 10]} />
              <meshStandardMaterial color="#ef4444" roughness={0.35} />
            </mesh>
            <mesh position={[0, 0.25, 0]}>
              <cylinderGeometry args={[0.025, 0.03, 0.12, 6]} />
              <meshStandardMaterial color="#78350f" roughness={0.85} />
            </mesh>
            <mesh position={[0.09, 0.27, 0]} rotation={[0, 0, -0.5]}>
              <boxGeometry args={[0.14, 0.05, 0.07]} />
              <meshStandardMaterial color="#22c55e" roughness={0.5} />
            </mesh>
          </group>
        )}

        {effect.foodType === 'honey' && (
          <group>
            <mesh castShadow>
              <cylinderGeometry args={[0.2, 0.23, 0.34, 12]} />
              <meshStandardMaterial
                color="#f59e0b"
                emissive="#d97706"
                emissiveIntensity={0.25}
                roughness={0.35}
              />
            </mesh>
            <mesh position={[0, 0.16, 0]}>
              <cylinderGeometry args={[0.21, 0.21, 0.09, 12]} />
              <meshStandardMaterial color="#fde047" roughness={0.25} />
            </mesh>
            <mesh position={[0, 0.22, 0]}>
              <cylinderGeometry args={[0.18, 0.19, 0.06, 12]} />
              <meshStandardMaterial color="#fffbeb" roughness={0.7} />
            </mesh>
          </group>
        )}

        {effect.foodType === 'pancake' && (
          <group>
            <mesh castShadow position={[0, -0.08, 0]}>
              <cylinderGeometry args={[0.28, 0.29, 0.1, 14]} />
              <meshStandardMaterial color="#d97706" roughness={0.75} />
            </mesh>
            <mesh castShadow position={[0, 0.03, 0]}>
              <cylinderGeometry args={[0.26, 0.27, 0.1, 14]} />
              <meshStandardMaterial color="#f59e0b" roughness={0.72} />
            </mesh>
            <mesh position={[0, 0.12, 0]}>
              <sphereGeometry args={[0.11, 10, 8]} />
              <meshStandardMaterial color="#fffbeb" roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.22, 0]}>
              <sphereGeometry args={[0.075, 8, 8]} />
              <meshStandardMaterial color="#ef4444" roughness={0.35} />
            </mesh>
          </group>
        )}
      </group>

      {/* 舞い上がるピンクハート＆金色星パーティクル */}
      {particles.map((p, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            particleRefs.current[idx] = el;
          }}
          visible={false}
        >
          {p.isHeart ? (
            <>
              <sphereGeometry args={[0.11, 8, 8]} />
              <meshStandardMaterial
                color="#fb7185"
                emissive="#f43f5e"
                emissiveIntensity={0.65}
              />
            </>
          ) : (
            <>
              <octahedronGeometry args={[0.11, 0]} />
              <meshStandardMaterial
                color="#fde047"
                emissive="#facc15"
                emissiveIntensity={0.75}
              />
            </>
          )}
        </mesh>
      ))}
    </group>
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
  onOrbitLockChange,
  islandRef,
  feedingEffect,
}: {
  monster: RanchMonster;
  basePosition: [number, number, number];
  selected: boolean;
  index: number;
  activeSpeech?: RanchWordItem | null;
  onNextSpeech?: () => void;
  onSelect: () => void;
  onOrbitLockChange: (locked: boolean) => void;
  islandRef: React.RefObject<THREE.Group | null>;
  feedingEffect?: RanchFeedingEffect | null;
}) {
  const { camera, gl } = useThree();
  const actorRef = useRef<THREE.Group>(null);
  const liftGroupRef = useRef<THREE.Group>(null);
  const motionGroupRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const starGroupRef = useRef<THREE.Group>(null);
  const fireGroupRef = useRef<THREE.Group>(null);

  // ドラッグ移動後の新しいホーム基準位置（離した場所からお散歩再開）
  const anchorRef = useRef<[number, number, number]>([...basePosition]);
  const facingYawRef = useRef<number | null>(null);
  const walkStateRef = useRef<{
    mode: 'walk' | 'pause';
    targetX: number;
    targetZ: number;
    pauseTimer: number;
    stepPhase: number;
  }>({
    mode: 'pause',
    targetX: basePosition[0],
    targetZ: basePosition[2],
    pauseTimer: 0.4 + index * 0.35,
    stepPhase: index * 1.1,
  });
  const clickReactRef = useRef(0);
  const lookAtCameraTimerRef = useRef(0);
  const isHoveredRef = useRef(false);
  const isDraggingRef = useRef(false);
  const landingBounceRef = useRef(0);
  const cleanupDragRef = useRef<(() => void) | null>(null);

  // レイキャスト用の一時オブジェクト（毎フレーム生成を避ける）
  const raycasterRef = useRef(new THREE.Raycaster());
  const ndcRef = useRef(new THREE.Vector2());
  const groundPlaneRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.25));
  const hitPointRef = useRef(new THREE.Vector3());

  const isHappy = monster.state === 'happy';
  const isRampage = monster.state === 'rampage';
  const isGone = monster.state === 'gone';

  // アンマウント時にドラッグ状態やカーソルが残らないように掃除
  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      if (isHoveredRef.current || isDraggingRef.current) {
        gl.domElement.style.cursor = 'auto';
      }
    };
  }, [gl]);

  const intersectGround = useCallback(
    (clientX: number, clientY: number): THREE.Vector3 | null => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      ndcRef.current.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      const islandY = islandRef.current?.position.y ?? 0;
      groundPlaneRef.current.constant = -(0.25 + islandY);
      raycasterRef.current.setFromCamera(ndcRef.current, camera);
      const hit = raycasterRef.current.ray.intersectPlane(
        groundPlaneRef.current,
        hitPointRef.current
      );
      return hit ? hit.clone() : null;
    },
    [camera, gl, islandRef]
  );

  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      cleanupDragRef.current?.();

      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let didDrag = false;

      // 現在の地面位置とのオフセットを計算し、掴んだ瞬間のガクつきを防止
      const currentX = actorRef.current?.position.x ?? anchorRef.current[0];
      const currentZ = actorRef.current?.position.z ?? anchorRef.current[2];
      const initialHit = intersectGround(startClientX, startClientY);
      const grabOffsetX = initialHit ? currentX - initialHit.x : 0;
      const grabOffsetZ = initialHit ? currentZ - initialHit.z : 0;

      // 掴み始めた瞬間に OrbitControls を同期停止してカメラ競合を防ぐ
      onOrbitLockChange(true);
      gl.domElement.style.cursor = 'grabbing';

      const handleWindowMove = (ev: PointerEvent) => {
        const distPx = Math.hypot(
          ev.clientX - startClientX,
          ev.clientY - startClientY
        );
        if (!didDrag && distPx > 6) {
          didDrag = true;
          isDraggingRef.current = true;
          landingBounceRef.current = 0;
          gl.domElement.style.cursor = 'grabbing';
        }
        if (didDrag) {
          const hit = intersectGround(ev.clientX, ev.clientY);
          if (hit) {
            const [clampedX, clampedZ] = clampToPasture(
              hit.x + grabOffsetX,
              hit.z + grabOffsetZ
            );
            anchorRef.current = [clampedX, 0.25, clampedZ];
          }
        }
      };

      const finishPointer = () => {
        window.removeEventListener('pointermove', handleWindowMove);
        window.removeEventListener('pointerup', finishPointer);
        window.removeEventListener('pointercancel', finishPointer);
        cleanupDragRef.current = null;

        onOrbitLockChange(false);
        gl.domElement.style.cursor = isHoveredRef.current ? 'grab' : 'auto';

        if (didDrag) {
          isDraggingRef.current = false;
          landingBounceRef.current = 1.0;
          walkStateRef.current.mode = 'pause';
          walkStateRef.current.pauseTimer = 0.8;
        } else {
          // 短いクリックはキャラが立ち止まってこちらを向き、ピョンと反応してメッセージ切替
          clickReactRef.current = 1.0;
          lookAtCameraTimerRef.current = 3.2;
          walkStateRef.current.mode = 'pause';
          walkStateRef.current.pauseTimer = 3.2;
          onSelect();
        }
      };

      window.addEventListener('pointermove', handleWindowMove);
      window.addEventListener('pointerup', finishPointer);
      window.addEventListener('pointercancel', finishPointer);

      cleanupDragRef.current = () => {
        window.removeEventListener('pointermove', handleWindowMove);
        window.removeEventListener('pointerup', finishPointer);
        window.removeEventListener('pointercancel', finishPointer);
        isDraggingRef.current = false;
        onOrbitLockChange(false);
      };
    },
    [gl, intersectGround, onOrbitLockChange, onSelect]
  );

  const handlePointerOver = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      isHoveredRef.current = true;
      if (!isDraggingRef.current) {
        gl.domElement.style.cursor = 'grab';
      }
    },
    [gl]
  );

  const handlePointerOut = useCallback(() => {
    isHoveredRef.current = false;
    if (!isDraggingRef.current) {
      gl.domElement.style.cursor = 'auto';
    }
  }, [gl]);

  useFrame((clockState, delta) => {
    const actor = actorRef.current;
    const lift = liftGroupRef.current;
    const g = motionGroupRef.current;
    if (!actor || !lift || !g) return;

    const elapsed = clockState.clock.elapsedTime;
    const t = elapsed + index * 1.4;
    const [ax, , az] = anchorRef.current;

    if (isDraggingRef.current) {
      // ドラッグ中：マウス位置へ滑らかに追従しつつ空中に持ち上げ＆バタバタ揺れ
      facingYawRef.current = null;
      actor.position.x = THREE.MathUtils.lerp(actor.position.x, ax, Math.min(1, delta * 22));
      actor.position.z = THREE.MathUtils.lerp(actor.position.z, az, Math.min(1, delta * 22));
      lift.position.y = THREE.MathUtils.lerp(lift.position.y, 1.08, Math.min(1, delta * 16));
      g.position.x = Math.sin(elapsed * 24) * 0.04;
      g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, Math.min(1, delta * 14));
      g.rotation.z = Math.sin(elapsed * 20) * 0.22;
      g.scale.x = THREE.MathUtils.lerp(g.scale.x, 0.94, Math.min(1, delta * 14));
      g.scale.y = THREE.MathUtils.lerp(g.scale.y, 1.09, Math.min(1, delta * 14));

      if (shadowRef.current) {
        shadowRef.current.scale.setScalar(
          THREE.MathUtils.lerp(shadowRef.current.scale.x, 0.68, Math.min(1, delta * 14))
        );
      }
    } else if (landingBounceRef.current > 0) {
      // 離した直後：地面にポヨンと着地するバウンス演出
      facingYawRef.current = null;
      landingBounceRef.current = Math.max(0, landingBounceRef.current - delta * 2.5);
      const p = 1 - landingBounceRef.current; // 0 -> 1
      actor.position.x = THREE.MathUtils.lerp(actor.position.x, ax, Math.min(1, delta * 16));
      actor.position.z = THREE.MathUtils.lerp(actor.position.z, az, Math.min(1, delta * 16));

      // 0〜0.35 で着地、0.35〜1.0 でポヨンと小さく跳ねる
      let bounceY = 0;
      let sx = 1;
      let sy = 1;
      if (p < 0.35) {
        const fall = 1 - p / 0.35;
        bounceY = fall * fall * 0.95;
        sx = 0.95 + (1 - fall) * 0.22;
        sy = 1.06 - (1 - fall) * 0.22;
      } else {
        const hop = (p - 0.35) / 0.65;
        bounceY = Math.sin(hop * Math.PI) * 0.28 * (1 - hop * 0.45);
        const squash = Math.sin(hop * Math.PI * 2) * 0.08 * (1 - hop);
        sx = 1 - squash;
        sy = 1 + squash;
      }
      lift.position.y = bounceY;
      g.position.x = 0;
      g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, Math.min(1, delta * 14));
      g.rotation.z = THREE.MathUtils.lerp(g.rotation.z, 0, Math.min(1, delta * 14));
      g.scale.set(sx, sy, 1);

      if (shadowRef.current) {
        shadowRef.current.scale.setScalar(
          THREE.MathUtils.lerp(shadowRef.current.scale.x, 1, Math.min(1, delta * 14))
        );
      }
    } else {
      // 通常モーション：地面をトコトコ歩く・立ち止まる・クリック反応
      lookAtCameraTimerRef.current = Math.max(0, lookAtCameraTimerRef.current - delta);

      let clickHopY = 0;
      let clickSquash = 0;
      if (clickReactRef.current > 0) {
        clickReactRef.current = Math.max(0, clickReactRef.current - delta * 3.0);
        const phase = 1 - clickReactRef.current; // 0 -> 1
        clickHopY = Math.sin(phase * Math.PI) * 0.24;
        clickSquash = Math.sin(phase * Math.PI * 2) * 0.08 * (1 - phase);
      }

      if (shadowRef.current) {
        shadowRef.current.scale.setScalar(
          THREE.MathUtils.lerp(shadowRef.current.scale.x, 1, Math.min(1, delta * 12))
        );
      }

      const feedElapsedMs =
        feedingEffect && feedingEffect.monsterId === monster.id
          ? Date.now() - feedingEffect.timestamp
          : -1;
      const isFeedingNow = feedElapsedMs >= 0 && feedElapsedMs < 2500;

      if (isFeedingNow) {
        // もぐもぐ演出：カメラを向いて2〜3回ピョンピョン跳ね＆もぐもぐ揺れ
        facingYawRef.current = null;
        const ft = feedElapsedMs / 1000;
        actor.position.x = THREE.MathUtils.lerp(actor.position.x, ax, Math.min(1, delta * 10));
        actor.position.z = THREE.MathUtils.lerp(actor.position.z, az, Math.min(1, delta * 10));
        lift.position.y = Math.abs(Math.sin(ft * 6.8)) * 0.65;
        g.position.x = 0;
        g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, Math.min(1, delta * 12));
        g.rotation.z = Math.sin(ft * 14) * 0.14;
        const chew = Math.sin(ft * 18) * 0.06;
        g.scale.set(1 + chew, 1 - chew, 1);
      } else if (monster.state === 'walk' || monster.state === 'happy') {
        const ws = walkStateRef.current;
        if (ws.mode === 'pause') {
          ws.pauseTimer -= delta;
          if (lookAtCameraTimerRef.current > 0) {
            facingYawRef.current = null;
          }
          lift.position.y = THREE.MathUtils.lerp(lift.position.y, clickHopY, Math.min(1, delta * 16));
          g.position.x = 0;
          g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, Math.min(1, delta * 12));
          g.rotation.z = THREE.MathUtils.lerp(
            g.rotation.z,
            lookAtCameraTimerRef.current > 0 ? 0 : Math.sin(t * 1.4) * 0.025,
            Math.min(1, delta * 10)
          );
          g.scale.x = THREE.MathUtils.lerp(g.scale.x, 1 - clickSquash, Math.min(1, delta * 14));
          g.scale.y = THREE.MathUtils.lerp(g.scale.y, 1 + clickSquash, Math.min(1, delta * 14));

          if (ws.pauseTimer <= 0) {
            const angle = Math.random() * Math.PI * 2;
            const radius = 0.9 + Math.random() * 1.5;
            const [tx, tz] = clampToPasture(
              ax + Math.cos(angle) * radius,
              az + Math.sin(angle) * radius
            );
            ws.targetX = tx;
            ws.targetZ = tz;
            ws.mode = 'walk';
          }
        } else {
          const dx = ws.targetX - actor.position.x;
          const dz = ws.targetZ - actor.position.z;
          const dist = Math.hypot(dx, dz);

          if (dist <= 0.12) {
            ws.mode = 'pause';
            ws.pauseTimer = 1.2 + Math.random() * 1.8;
          } else {
            const speed = isHappy ? 1.05 : 0.78;
            const step = Math.min(dist, speed * delta);
            const [nx, nz] = clampToPasture(
              actor.position.x + (dx / dist) * step,
              actor.position.z + (dz / dist) * step
            );
            actor.position.x = nx;
            actor.position.z = nz;
            facingYawRef.current = Math.atan2(dx, dz);

            ws.stepPhase += delta * (isHappy ? 11 : 8.5);
            const stepWave = Math.sin(ws.stepPhase);
            const stepAbs = Math.abs(stepWave);
            lift.position.y = stepAbs * (isHappy ? 0.08 : 0.055) + clickHopY;
            g.position.x = 0;
            g.rotation.z = stepWave * 0.075;
            g.rotation.x = stepAbs * 0.04;
            g.scale.set(
              1 + (stepAbs - 0.5) * 0.04 - clickSquash,
              1 - (stepAbs - 0.5) * 0.04 + clickSquash,
              1
            );
          }
        }
      } else if (monster.state === 'rampage') {
        facingYawRef.current = null;
        actor.position.x = THREE.MathUtils.lerp(actor.position.x, ax, Math.min(1, delta * 8));
        actor.position.z = THREE.MathUtils.lerp(actor.position.z, az, Math.min(1, delta * 8));
        g.position.x = Math.sin(t * 38) * 0.07;
        lift.position.y = Math.abs(Math.sin(t * 14)) * 0.09 + clickHopY;
        g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, Math.min(1, delta * 10));
        g.rotation.z = Math.sin(t * 30) * 0.09;
        g.scale.x = THREE.MathUtils.lerp(g.scale.x, 1 - clickSquash, Math.min(1, delta * 14));
        g.scale.y = THREE.MathUtils.lerp(g.scale.y, 1 + clickSquash, Math.min(1, delta * 14));
      } else {
        // gone
        facingYawRef.current = null;
        actor.position.x = THREE.MathUtils.lerp(actor.position.x, ax, Math.min(1, delta * 6));
        actor.position.z = THREE.MathUtils.lerp(actor.position.z, az, Math.min(1, delta * 6));
        lift.position.y = 0.06 + Math.sin(t * 2.0) * 0.04 + clickHopY;
        g.position.x = 0;
        g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, Math.min(1, delta * 10));
        g.rotation.z = 0;
        g.scale.x = THREE.MathUtils.lerp(g.scale.x, 1 - clickSquash, Math.min(1, delta * 14));
        g.scale.y = THREE.MathUtils.lerp(g.scale.y, 1 + clickSquash, Math.min(1, delta * 14));
      }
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
    ? `[暴走] ${monster.name}`
    : isGone
    ? `[脱走] ${monster.name}`
    : isHappy
    ? `[ごきげん] ${monster.name}`
    : monster.name;

  return (
    <group ref={actorRef} position={basePosition}>
      {/* 足元の地面影（持ち上げ中は小さく薄くなる） */}
      <mesh ref={shadowRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.56 * RANCH_CHIBI_SCALE, 20]} />
        <meshBasicMaterial color="#0b2914" transparent opacity={isGone ? 0.16 : 0.35} />
      </mesh>

      {/* 状態・選択リング */}
      {(selected || isRampage || isGone) && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <ringGeometry args={[0.64 * RANCH_CHIBI_SCALE, 0.82 * RANCH_CHIBI_SCALE, 24]} />
          <meshBasicMaterial
            color={
              isRampage ? '#ef4444' : isGone ? '#94a3b8' : '#facc15'
            }
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* 持ち上げ・バウンス用リグ（キャラ本体＋頭上木札・吹き出しが一緒に浮く） */}
      <group ref={liftGroupRef}>
        {/* キャラクター本体＋揺れ・拡縮モーション（クリック＆ドラッグ判定対象） */}
        <group
          ref={motionGroupRef}
          onPointerDown={handlePointerDown}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
        >
          <group scale={RANCH_CHIBI_SCALE}>
            <Suspense fallback={null}>
              <ChibiModel3D
                style={monster.style}
                state={monster.state}
                facingYawRef={facingYawRef}
              />
            </Suspense>

            {/* なつき度MAX（leitnerBox >= 5）の「👑 黄金の王冠」デコレーション */}
            {monster.leitnerBox >= 5 && !isGone && <GoldenCrown3D />}

            {/* えさをあげたときの3Dもぐもぐ演出（落下えさ＋ハート＆星） */}
            {feedingEffect && feedingEffect.monsterId === monster.id && (
              <FeedingEffect3D
                key={feedingEffect.timestamp}
                effect={feedingEffect}
              />
            )}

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
    </group>
  );
}

let cachedCloudGeometries: { bright: THREE.BufferGeometry; soft: THREE.BufferGeometry } | null = null;
function getCachedCloudGeometries() {
  if (cachedCloudGeometries) return cachedCloudGeometries;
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
  const brightParts: THREE.BufferGeometry[] = [];
  const softParts: THREE.BufferGeometry[] = [];
  const addSphere = (
    list: THREE.BufferGeometry[],
    radius: number,
    cloudPos: [number, number, number],
    cloudScale: number,
    off: [number, number, number]
  ) => {
    const g = new THREE.SphereGeometry(radius, 10, 8);
    g.scale(cloudScale, cloudScale, cloudScale);
    g.translate(
      cloudPos[0] + off[0] * cloudScale,
      cloudPos[1] + off[1] * cloudScale,
      cloudPos[2] + off[2] * cloudScale
    );
    list.push(g);
  };
  for (const { pos, scale } of clouds) {
    addSphere(brightParts, 0.72, pos, scale, [0, 0, 0]);
    addSphere(softParts, 0.52, pos, scale, [0.6, -0.08, 0.12]);
    addSphere(softParts, 0.48, pos, scale, [-0.56, -0.1, -0.05]);
    addSphere(brightParts, 0.45, pos, scale, [0.14, 0.22, -0.16]);
  }
  const bright = mergeGeometries(brightParts);
  const soft = mergeGeometries(softParts);
  brightParts.forEach((g) => g.dispose());
  softParts.forEach((g) => g.dispose());
  cachedCloudGeometries = { bright, soft };
  return cachedCloudGeometries;
}

const DriftingClouds = React.memo(function DriftingClouds() {
  const cloudGroupRef = useRef<THREE.Group>(null);
  const { bright, soft } = useMemo(() => getCachedCloudGeometries(), []);

  useFrame((state) => {
    if (!cloudGroupRef.current) return;
    cloudGroupRef.current.rotation.y = state.clock.elapsedTime * 0.032;
  });

  return (
    <group ref={cloudGroupRef}>
      <mesh geometry={bright}>
        <meshStandardMaterial color="#ffffff" roughness={0.95} />
      </mesh>
      <mesh geometry={soft}>
        <meshStandardMaterial color="#f8fafc" roughness={0.95} />
      </mesh>
    </group>
  );
});

// 草原を舞う光の粒＆蝶々のようなふんわりパーティクル
const FloatingSkyParticles = React.memo(function FloatingSkyParticles() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const geometry = useMemo(() => new THREE.OctahedronGeometry(1, 0), []);

  useEffect(() => () => geometry.dispose(), [geometry]);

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

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const c = new THREE.Color();
    particles.forEach((p, idx) => {
      c.set(p.color);
      mesh.setColorAt(idx, c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [particles]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = state.clock.elapsedTime;
    particles.forEach((p, idx) => {
      dummy.position.set(
        p.base[0] + Math.sin(t * p.speed + p.phase) * 0.45,
        p.base[1] + Math.sin(t * (p.speed * 1.3) + p.phase) * 0.35,
        p.base[2] + Math.cos(t * (p.speed * 0.8) + p.phase) * 0.4
      );
      dummy.rotation.set(0, t * 1.8 + p.phase, 0);
      dummy.scale.setScalar(p.size);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[geometry, undefined, particles.length]} frustumCulled={false}>
      <meshBasicMaterial transparent opacity={0.85} />
    </instancedMesh>
  );
});

// ゆっくり羽根が回転する木製の風車（ウィンドミル）
// 牧場の小物（.glb）を置く。読み込めないときは fallback（図形の簡易モデル）を同じ位置に出す
function RanchProp({
  model,
  position,
  rotation,
  fallback = null,
}: {
  model: GlbModelSpec;
  position: [number, number, number];
  rotation?: [number, number, number];
  fallback?: React.ReactNode;
}) {
  return (
    <group position={position} rotation={rotation}>
      <FittedGlb spec={model} cloneMaterials={false} fallback={fallback} />
    </group>
  );
}

// 風車（.glb の塔＋回る羽根）。塔が読み込めないときは図形の風車を出す
function WoodenWindmill({ position }: { position: [number, number, number] }) {
  const bladesRef = useRef<THREE.Group>(null);
  const tower = RANCH_MODELS.windmillTower;

  useFrame((_, delta) => {
    if (!bladesRef.current) return;
    bladesRef.current.rotation.z -= delta * 0.55;
  });

  return (
    <group position={position} rotation={[0, 0.28, 0]}>
      <FittedGlb spec={tower} cloneMaterials={false} fallback={<ProceduralWindmill />} />
      <group
        ref={bladesRef}
        position={[0, WINDMILL_HUB.y * tower.height, WINDMILL_HUB.z * tower.height + 0.02]}
      >
        <group rotation={[Math.PI / 2, 0, 0]}>
          <FittedGlb spec={RANCH_MODELS.windmillBlades} cloneMaterials={false} />
        </group>
      </group>
    </group>
  );
}

// 図形で作った風車（.glb が読み込めないとき）
function ProceduralWindmill() {
  const bladesRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!bladesRef.current) return;
    bladesRef.current.rotation.z -= delta * 0.55;
  });

  return (
    <group>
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

// 飼育エリア：黄金色の牧草ロール（干草）＆木製エサ箱＆水飲み桶＆ミルク缶
function HayBalesAndTrough() {
  return (
    <group>
      {/* 干草ロール（藁の俵：3個積み＋手前に1個転がり） */}
      <RanchProp model={RANCH_MODELS.hayBales} position={[-4.85, 0.25, 2.35]} rotation={[0, 0.42, 0]} fallback={<>
        {[
          { pos: [-0.39, 0.3, 0] as [number, number, number], rotY: 0 },
          { pos: [0.39, 0.3, 0.08] as [number, number, number], rotY: 0.12 },
          { pos: [0, 0.84, 0.03] as [number, number, number], rotY: -0.08 },
          { pos: [-0.88, 0.29, 0.56] as [number, number, number], rotY: 0.65 },
        ].map((bale, idx) => (
          <group key={idx} position={bale.pos} rotation={[0, bale.rotY, Math.PI / 2]}>
            <mesh castShadow receiveShadow>
              <cylinderGeometry args={[0.31, 0.31, 0.78, 12]} />
              <meshStandardMaterial color="#eab308" roughness={0.92} />
            </mesh>
            {/* 断面の色味 */}
            <mesh position={[0, 0.392, 0]}>
              <cylinderGeometry args={[0.25, 0.25, 0.01, 10]} />
              <meshStandardMaterial color="#facc15" roughness={0.9} />
            </mesh>
            {/* 麻紐バンド2本 */}
            <mesh position={[0, 0.2, 0]}>
              <cylinderGeometry args={[0.32, 0.32, 0.045, 12]} />
              <meshStandardMaterial color="#92400e" roughness={0.9} />
            </mesh>
            <mesh position={[0, -0.2, 0]}>
              <cylinderGeometry args={[0.32, 0.32, 0.045, 12]} />
              <meshStandardMaterial color="#92400e" roughness={0.9} />
            </mesh>
          </group>
        ))}

        {/* 角型の干し草ベイル（納屋横の雰囲気） */}
        <mesh castShadow receiveShadow position={[0.98, 0.22, -0.35]} rotation={[0, -0.28, 0]}>
          <boxGeometry args={[0.72, 0.44, 0.48]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.94} />
        </mesh>
      </>} />

      {/* 木製エサ箱（こんもり牧草入り） */}
      <RanchProp model={RANCH_MODELS.feedTrough} position={[-4.25, 0.25, 3.65]} rotation={[0, 0.48, 0]} fallback={<>
        <mesh castShadow receiveShadow position={[0, 0.14, 0]}>
          <boxGeometry args={[1.18, 0.12, 0.54]} />
          <meshStandardMaterial color="#653a18" roughness={0.88} />
        </mesh>
        <mesh castShadow position={[0, 0.3, 0.24]}>
          <boxGeometry args={[1.22, 0.28, 0.07]} />
          <meshStandardMaterial color="#9a6330" roughness={0.82} />
        </mesh>
        <mesh castShadow position={[0, 0.3, -0.24]}>
          <boxGeometry args={[1.22, 0.28, 0.07]} />
          <meshStandardMaterial color="#9a6330" roughness={0.82} />
        </mesh>
        <mesh castShadow position={[-0.57, 0.3, 0]}>
          <boxGeometry args={[0.08, 0.28, 0.5]} />
          <meshStandardMaterial color="#7c4a21" roughness={0.82} />
        </mesh>
        <mesh castShadow position={[0.57, 0.3, 0]}>
          <boxGeometry args={[0.08, 0.28, 0.5]} />
          <meshStandardMaterial color="#7c4a21" roughness={0.82} />
        </mesh>
        {/* こんもり盛られた牧草・穀物 */}
        <mesh position={[-0.26, 0.38, 0]} scale={[1.2, 0.65, 0.85]}>
          <sphereGeometry args={[0.24, 8, 6]} />
          <meshStandardMaterial color="#facc15" roughness={0.95} />
        </mesh>
        <mesh position={[0.18, 0.4, 0.02]} scale={[1.3, 0.7, 0.85]}>
          <sphereGeometry args={[0.25, 8, 6]} />
          <meshStandardMaterial color="#eab308" roughness={0.95} />
        </mesh>
      </>} />

      {/* 水の入った木製水飲み桶 ＋ ミルク缶 */}
      <RanchProp model={RANCH_MODELS.waterTroughMilkCan} position={[-2.95, 0.25, 4.45]} rotation={[0, 0.35, 0]} fallback={<>
        <mesh castShadow receiveShadow position={[0, 0.14, 0]}>
          <boxGeometry args={[1.24, 0.12, 0.58]} />
          <meshStandardMaterial color="#653a18" roughness={0.88} />
        </mesh>
        <mesh castShadow position={[0, 0.31, 0.26]}>
          <boxGeometry args={[1.28, 0.3, 0.07]} />
          <meshStandardMaterial color="#8d5a2b" roughness={0.82} />
        </mesh>
        <mesh castShadow position={[0, 0.31, -0.26]}>
          <boxGeometry args={[1.28, 0.3, 0.07]} />
          <meshStandardMaterial color="#8d5a2b" roughness={0.82} />
        </mesh>
        <mesh castShadow position={[-0.6, 0.31, 0]}>
          <boxGeometry args={[0.08, 0.3, 0.54]} />
          <meshStandardMaterial color="#7c4a21" roughness={0.82} />
        </mesh>
        <mesh castShadow position={[0.6, 0.31, 0]}>
          <boxGeometry args={[0.08, 0.3, 0.54]} />
          <meshStandardMaterial color="#7c4a21" roughness={0.82} />
        </mesh>
        {/* 澄んだ水面 */}
        <mesh position={[0, 0.38, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.12, 0.46]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0284c7"
            emissiveIntensity={0.24}
            roughness={0.12}
          />
        </mesh>
        {/* 脇に置いたブリキのミルク缶 */}
        <group position={[0.92, 0, 0.05]}>
          <mesh castShadow position={[0, 0.22, 0]}>
            <cylinderGeometry args={[0.14, 0.16, 0.44, 10]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.45} roughness={0.35} />
          </mesh>
          <mesh castShadow position={[0, 0.48, 0]}>
            <cylinderGeometry args={[0.1, 0.14, 0.1, 10]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.45} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.55, 0]}>
            <cylinderGeometry args={[0.11, 0.11, 0.05, 10]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.5} roughness={0.35} />
          </mesh>
        </group>
      </>} />
    </group>
  );
}

// 牧場の小さな木の案内看板 ＋ 切り株＆きのこ
function RanchSignpostAndStump() {
  return (
    <group>
      {/* 入口横の小さな木製案内看板 */}
      <RanchProp model={RANCH_MODELS.signboard} position={[2.25, 0.25, 5.55]} rotation={[0, -0.35, 0]} fallback={<>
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
      </>} />

      {/* 切り株 ＋ 可愛い赤きのこ */}
      <RanchProp model={RANCH_MODELS.treeStump} position={[-5.35, 0.25, -0.35]} fallback={<>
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
      </>} />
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

// 王道の赤い牧場納屋（バーン：白い×枠の両開き扉付き）＆ 隣接サイロ（ドーム屋根）
function RedRanchBarnAndSilo() {
  return (
    <group position={[0.42, 0.58, -3.72]}>
      {/* ================= 牧場納屋（バーン）本体 ================= */}
      <FittedGlb spec={RANCH_MODELS.barn} cloneMaterials={false} fallback={<group>
        {/* 石の基礎台座 */}
        <mesh receiveShadow position={[0, 0.1, 0]}>
          <boxGeometry args={[2.46, 0.2, 1.94]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.92} />
        </mesh>

        {/* 赤茶〜バーンレッドの外壁（温かみのある牧場納屋色） */}
        <mesh castShadow receiveShadow position={[0, 0.78, 0]}>
          <boxGeometry args={[2.32, 1.18, 1.78]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.82} />
        </mesh>

        {/* 縦板の壁テクスチャ風リブ（正面・背面） */}
        {[-0.95, -0.68, 0.68, 0.95].map((x, idx) => (
          <mesh key={idx} position={[x, 0.78, 0.895]}>
            <boxGeometry args={[0.04, 1.14, 0.02]} />
            <meshStandardMaterial color="#991b1b" roughness={0.88} />
          </mesh>
        ))}

        {/* 四隅＆腰壁の白いコーナー枠トリム */}
        {[
          [-1.15, 0.78, 0.88],
          [1.15, 0.78, 0.88],
          [-1.15, 0.78, -0.88],
          [1.15, 0.78, -0.88],
        ].map(([x, y, z], idx) => (
          <mesh key={idx} castShadow position={[x, y, z]}>
            <boxGeometry args={[0.11, 1.2, 0.11]} />
            <meshStandardMaterial color="#fffdf7" roughness={0.72} />
          </mesh>
        ))}

        {/* 屋根下の白い軒先トリム帯 */}
        <mesh castShadow position={[0, 1.38, 0]}>
          <boxGeometry args={[2.52, 0.09, 1.98]} />
          <meshStandardMaterial color="#fffdf7" roughness={0.7} />
        </mesh>

        {/* 妻壁（前後 z=±0.89 にぴったり揃う三角柱切妻壁） */}
        <mesh
          castShadow
          position={[0, 1.665, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[1, 1, 0.45]}
        >
          <cylinderGeometry args={[1.34, 1.34, 1.78, 3]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.82} />
        </mesh>

        {/* クラシックな2段勾配の牧場バーン屋根（ギャンブレル風） */}
        {/* 左下スロープ */}
        <mesh castShadow position={[-0.92, 1.68, 0]} rotation={[0, 0, 0.92]}>
          <boxGeometry args={[0.92, 0.11, 2.12]} />
          <meshStandardMaterial color="#7f1d1d" roughness={0.72} />
        </mesh>
        {/* 右下スロープ */}
        <mesh castShadow position={[0.92, 1.68, 0]} rotation={[0, 0, -0.92]}>
          <boxGeometry args={[0.92, 0.11, 2.12]} />
          <meshStandardMaterial color="#7f1d1d" roughness={0.72} />
        </mesh>
        {/* 左上スロープ */}
        <mesh castShadow position={[-0.36, 2.12, 0]} rotation={[0, 0, 0.42]}>
          <boxGeometry args={[0.88, 0.11, 2.12]} />
          <meshStandardMaterial color="#991b1b" roughness={0.7} />
        </mesh>
        {/* 右上スロープ */}
        <mesh castShadow position={[0.36, 2.12, 0]} rotation={[0, 0, -0.42]}>
          <boxGeometry args={[0.88, 0.11, 2.12]} />
          <meshStandardMaterial color="#991b1b" roughness={0.7} />
        </mesh>
        {/* 白い棟木＆妻側白い縁取り */}
        <mesh castShadow position={[0, 2.31, 0]}>
          <boxGeometry args={[0.16, 0.09, 2.16]} />
          <meshStandardMaterial color="#fffdf7" roughness={0.68} />
        </mesh>

        {/* 屋根頂上の小さな牧場クーポラ（採光塔＋金の風見飾り） */}
        <group position={[0, 2.48, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.42, 0.34, 0.42]} />
            <meshStandardMaterial color="#fffdf7" roughness={0.72} />
          </mesh>
          <mesh castShadow position={[0, 0.3, 0]} rotation={[0, Math.PI / 4, 0]}>
            <coneGeometry args={[0.36, 0.3, 4]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.68} />
          </mesh>
          <mesh position={[0, 0.52, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 0.22, 6]} />
            <meshStandardMaterial color="#facc15" metalness={0.5} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.62, 0]}>
            <sphereGeometry args={[0.06, 8, 8]} />
            <meshStandardMaterial color="#facc15" metalness={0.5} roughness={0.3} />
          </mesh>
        </group>

        {/* 屋根裏の干し草ロフト窓（正面中央上） */}
        <group position={[0, 1.72, 0.91]}>
          <mesh>
            <boxGeometry args={[0.52, 0.44, 0.06]} />
            <meshStandardMaterial color="#fffdf7" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0, 0.02]}>
            <boxGeometry args={[0.4, 0.32, 0.04]} />
            <meshStandardMaterial
              color="#fde047"
              emissive="#f59e0b"
              emissiveIntensity={0.45}
            />
          </mesh>
          {/* ロフト窓の白い十字桟 */}
          <mesh position={[0, 0, 0.045]}>
            <boxGeometry args={[0.42, 0.04, 0.02]} />
            <meshStandardMaterial color="#ffffff" roughness={0.65} />
          </mesh>
          <mesh position={[0, 0, 0.045]}>
            <boxGeometry args={[0.04, 0.34, 0.02]} />
            <meshStandardMaterial color="#ffffff" roughness={0.65} />
          </mesh>
        </group>

        {/* 大きな両開きバーン扉（アイコン的な白い「×（バッテン）」枠線付き！） */}
        <group position={[0, 0.66, 0.9]}>
          {/* 外周の白い大枠 */}
          <mesh position={[0, 0.02, -0.01]}>
            <boxGeometry args={[1.18, 0.96, 0.05]} />
            <meshStandardMaterial color="#fffdf7" roughness={0.72} />
          </mesh>
          {/* 左右の扉パネル（左扉・右扉） */}
          {[-0.27, 0.27].map((xLeaf, idx) => (
            <group key={idx} position={[xLeaf, 0, 0.02]}>
              {/* 赤茶の扉板 */}
              <mesh>
                <boxGeometry args={[0.5, 0.86, 0.045]} />
                <meshStandardMaterial color="#9f1d1d" roughness={0.8} />
              </mesh>
              {/* 扉の上下・左右の白い縁枠 */}
              <mesh position={[0, 0.4, 0.028]}>
                <boxGeometry args={[0.5, 0.065, 0.02]} />
                <meshStandardMaterial color="#ffffff" roughness={0.65} />
              </mesh>
              <mesh position={[0, -0.4, 0.028]}>
                <boxGeometry args={[0.5, 0.065, 0.02]} />
                <meshStandardMaterial color="#ffffff" roughness={0.65} />
              </mesh>
              <mesh position={[-0.22, 0, 0.028]}>
                <boxGeometry args={[0.06, 0.86, 0.02]} />
                <meshStandardMaterial color="#ffffff" roughness={0.65} />
              </mesh>
              <mesh position={[0.22, 0, 0.028]}>
                <boxGeometry args={[0.06, 0.86, 0.02]} />
                <meshStandardMaterial color="#ffffff" roughness={0.65} />
              </mesh>
              {/* 白い「×（バッテン）」斜め枠線 2本 */}
              <mesh position={[0, 0, 0.032]} rotation={[0, 0, 0.56]}>
                <boxGeometry args={[0.065, 0.88, 0.022]} />
                <meshStandardMaterial color="#ffffff" roughness={0.65} />
              </mesh>
              <mesh position={[0, 0, 0.032]} rotation={[0, 0, -0.56]}>
                <boxGeometry args={[0.065, 0.88, 0.022]} />
                <meshStandardMaterial color="#ffffff" roughness={0.65} />
              </mesh>
              {/* 扉中央の金色取っ手 */}
              <mesh position={[idx === 0 ? 0.16 : -0.16, 0, 0.05]}>
                <sphereGeometry args={[0.038, 8, 8]} />
                <meshStandardMaterial color="#facc15" metalness={0.5} roughness={0.3} />
              </mesh>
            </group>
          ))}
        </group>

        {/* 正面左右の暖かい明かり窓（白い格子枠付き） */}
        {[-0.86, 0.86].map((xPos, idx) => (
          <group key={idx} position={[xPos, 0.84, 0.9]}>
            <mesh>
              <boxGeometry args={[0.32, 0.34, 0.04]} />
              <meshStandardMaterial color="#ffffff" roughness={0.65} />
            </mesh>
            <mesh position={[0, 0, 0.015]}>
              <boxGeometry args={[0.24, 0.26, 0.03]} />
              <meshStandardMaterial
                color="#fde047"
                emissive="#f59e0b"
                emissiveIntensity={0.5}
              />
            </mesh>
            <mesh position={[0, 0, 0.035]}>
              <boxGeometry args={[0.26, 0.032, 0.02]} />
              <meshStandardMaterial color="#ffffff" roughness={0.65} />
            </mesh>
            <mesh position={[0, 0, 0.035]}>
              <boxGeometry args={[0.032, 0.28, 0.02]} />
              <meshStandardMaterial color="#ffffff" roughness={0.65} />
            </mesh>
          </group>
        ))}
      </group>} />

      {/* ================= 隣接する牧場サイロ（穀物貯蔵庫） ================= */}
      <group position={[2.2, 0, -0.12]}>
        <FittedGlb spec={RANCH_MODELS.silo} cloneMaterials={false} fallback={<group position={[-0.38, 0, 0]}>
        {/* 石造りの基礎 */}
        <mesh castShadow receiveShadow position={[0, 0.14, 0]}>
          <cylinderGeometry args={[0.72, 0.78, 0.28, 16]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.92} />
        </mesh>

        {/* 円筒形のサイロ本体（温かみのあるクリームレンガ色） */}
        <mesh castShadow receiveShadow position={[0, 1.32, 0]}>
          <cylinderGeometry args={[0.66, 0.68, 2.16, 18]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.82} />
        </mesh>

        {/* 鉄・木製の補強リング（3段） */}
        {[0.68, 1.32, 1.96].map((yPos, idx) => (
          <mesh key={idx} position={[0, yPos, 0]}>
            <cylinderGeometry args={[0.69, 0.69, 0.075, 18]} />
            <meshStandardMaterial color="#991b1b" roughness={0.72} />
          </mesh>
        ))}

        {/* サイロ側面の小窓＆点検ハシゴ */}
        <mesh position={[0, 1.62, 0.66]}>
          <boxGeometry args={[0.22, 0.26, 0.06]} />
          <meshStandardMaterial color="#78350f" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.96, 0.66]}>
          <boxGeometry args={[0.22, 0.26, 0.06]} />
          <meshStandardMaterial color="#78350f" roughness={0.82} />
        </mesh>
        {/* 軒の白いリング縁 */}
        <mesh position={[0, 2.41, 0]}>
          <cylinderGeometry args={[0.72, 0.72, 0.08, 18]} />
          <meshStandardMaterial color="#fffdf7" roughness={0.7} />
        </mesh>

        {/* 象徴的なドーム屋根（シルバーメタリック＋頂上の飾り） */}
        <mesh castShadow position={[0, 2.44, 0]}>
          <sphereGeometry args={[0.68, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial
            color="#cbd5e1"
            metalness={0.45}
            roughness={0.34}
          />
        </mesh>
        {/* ドーム頂上の丸キャップ */}
        <mesh position={[0, 3.16, 0]}>
          <sphereGeometry args={[0.09, 10, 10]} />
          <meshStandardMaterial color="#facc15" metalness={0.5} roughness={0.3} />
        </mesh>
      </group>} />
      </group>
    </group>
  );
}

// ================================================================
// 島の地形（コードで生成）：芝生の上面・丘・土の道・草の垂れ・地層の岩盤
// ================================================================
const GROUND_Y = 0.24;
const ISLAND_RADIUS = 7.1;
const HILL_HEIGHT = 0.34; // 納屋・風車が建つ奥の丘（上面 y≈0.58）

// 決定的な乱数・ノイズ（毎回同じ見た目にする）
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number) {
  return (
    valueNoise(x, y) * 0.55 +
    valueNoise(x * 2.03 + 5.2, y * 2.03 - 1.7) * 0.3 +
    valueNoise(x * 4.1 - 3.1, y * 4.1 + 7.3) * 0.15
  );
}

function smoothstep(e0: number, e1: number, x: number) {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// 奥の丘：角の丸い長方形の台地（x -3.3〜3.5 / z -5.3〜-2.6）
function hillFactor(x: number, z: number) {
  const ex = Math.abs(x - 0.1) / 3.4;
  const ez = Math.abs(z + 3.95) / 1.35;
  const e = Math.pow(Math.pow(ex, 4) + Math.pow(ez, 4), 0.25);
  return 1 - smoothstep(1, 1.33, e);
}

// 地面の高さ（木などの小物を地面に合わせて置くのにも使う）
function terrainHeight(x: number, z: number) {
  const r = Math.hypot(x, z);
  const rimDrop = r > 6.82 ? 0.09 * Math.pow((r - 6.82) / 0.28, 2) : 0;
  return GROUND_Y + HILL_HEIGHT * hillFactor(x, z) - rimDrop;
}

// 納屋前から入口ゲートへ続く土の小道（飛び石の中心線）
const PATH_POINTS: [number, number][] = [
  [0.42, -2.55],
  [0.34, -1.15],
  [0.2, 0.3],
  [0.1, 1.7],
  [0.04, 3.2],
  [0.01, 4.7],
  [0.0, 7.4],
];

function distanceToPath(x: number, z: number) {
  let best = Infinity;
  for (let i = 0; i < PATH_POINTS.length - 1; i++) {
    const [ax, az] = PATH_POINTS[i];
    const [bx, bz] = PATH_POINTS[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}

// 池の位置（PondAndWaterfall と同じ回転で求める）
const POND_CENTER: [number, number] = [
  POND_CENTER_LOCAL_X * Math.cos(WATERFALL_ANGLE),
  POND_CENTER_LOCAL_X * Math.sin(WATERFALL_ANGLE),
];

const GRASS_COLORS = {
  light: new THREE.Color('#8ed94c'),
  mid: new THREE.Color('#47bd55'),
  deep: new THREE.Color('#2c9445'),
  rim: new THREE.Color('#237a3b'),
  straw: new THREE.Color('#d8d27a'),
  dirt: new THREE.Color('#d8b276'),
  dirtDeep: new THREE.Color('#bf9456'),
};

const _dirtScratch = new THREE.Color();

function groundColor(x: number, z: number, out: THREE.Color) {
  const r = Math.hypot(x, z);
  out.copy(GRASS_COLORS.mid).lerp(GRASS_COLORS.light, smoothstep(0.32, 0.72, fbm(x * 0.32, z * 0.32)));
  // 濃い緑のまだら
  out.lerp(GRASS_COLORS.deep, smoothstep(0.58, 0.8, fbm(x * 0.55 + 11, z * 0.55 - 4)) * 0.55);
  // 中央を明るく・外周を少し濃く（日なた感）
  out.lerp(GRASS_COLORS.light, (1 - smoothstep(0, 5.5, r)) * 0.15);
  out.lerp(GRASS_COLORS.rim, smoothstep(5.9, 7.0, r) * 0.45);
  // 丘の斜面に軽い陰
  const h = hillFactor(x, z);
  out.lerp(GRASS_COLORS.deep, h * (1 - h) * 4 * 0.28);
  // 干し草置き場まわりは少し黄色っぽい
  out.lerp(GRASS_COLORS.straw, (1 - smoothstep(0.6, 2.0, Math.hypot(x + 4.4, z - 3.1))) * 0.35);
  // 土の小道（縁はノイズでゆらす）
  const edge = 0.5 + (fbm(x * 1.6, z * 1.6) - 0.5) * 0.28;
  const d = distanceToPath(x, z);
  const pathMask = 1 - smoothstep(edge - 0.12, edge + 0.08, d);
  if (pathMask > 0) {
    _dirtScratch.copy(GRASS_COLORS.dirt).lerp(GRASS_COLORS.dirtDeep, fbm(x * 2.2, z * 2.2) * 0.7);
    out.lerp(_dirtScratch, pathMask);
  }
  // 納屋の大扉前の土間
  const apron = 1 - smoothstep(0.75, 1.0, Math.hypot((x - 0.42) / 1.5, (z + 2.55) / 0.55));
  if (apron > 0) out.lerp(GRASS_COLORS.dirt, apron * 0.9);
  return out;
}

function buildGroundGeometry() {
  const rings = 60;
  const segs = 160;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const c = new THREE.Color();

  const push = (x: number, z: number) => {
    positions.push(x, terrainHeight(x, z), z);
    groundColor(x, z, c);
    colors.push(c.r, c.g, c.b);
  };

  push(0, 0);
  for (let i = 1; i <= rings; i++) {
    const r = (i / rings) * ISLAND_RADIUS;
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      push(Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  for (let j = 0; j < segs; j++) {
    indices.push(0, 1 + ((j + 1) % segs), 1 + j);
  }
  for (let i = 1; i < rings; i++) {
    const inner = 1 + (i - 1) * segs;
    const outer = 1 + i * segs;
    for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % segs;
      indices.push(inner + j, inner + j2, outer + j);
      indices.push(inner + j2, outer + j2, outer + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 島の縁から岩盤へ垂れ下がる芝生のフチ（ぽってりした波形）
function buildGrassLipGeometry() {
  const segs = 120;
  const radius = ISLAND_RADIUS + 0.03;
  const topY = GROUND_Y - 0.09;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= segs; j++) {
    const a = (j / segs) * Math.PI * 2;
    const x = Math.cos(a);
    const z = Math.sin(a);
    // 大小2つの波でしずく状の垂れを作る。下の浮島の .glb の草の上端まで届く長さにして、
    // 横から見たときに地面と島の間に隙間が見えないようにする
    const drip =
      0.3 +
      0.14 * Math.pow(Math.max(0, Math.sin(a * 23 + Math.sin(a * 5) * 2)), 3) +
      0.08 * fbm(x * 3 + 7, z * 3 + 7);
    positions.push(x * radius, topY + 0.01, z * radius);
    positions.push(x * (radius - 0.015), topY - drip, z * (radius - 0.015));
  }
  for (let j = 0; j < segs; j++) {
    const a = j * 2;
    indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 地層が見える一体型の岩盤（下に向かって細くなる逆円錐のシルエット）
const ROCK_PROFILE: { y: number; r: number; jitter: number }[] = [
  { y: 0.04, r: 7.06, jitter: 0 },
  { y: -0.32, r: 7.0, jitter: 0.025 },
  { y: -0.85, r: 6.72, jitter: 0.07 },
  { y: -1.45, r: 6.05, jitter: 0.1 },
  { y: -2.1, r: 5.05, jitter: 0.12 },
  { y: -2.8, r: 3.95, jitter: 0.13 },
  { y: -3.5, r: 2.85, jitter: 0.14 },
  { y: -4.2, r: 1.85, jitter: 0.15 },
  { y: -4.85, r: 0.95, jitter: 0.16 },
];
const ROCK_TIP_Y = -5.6;

const ROCK_STRATA = ['#b98353', '#a8693a', '#95582c', '#844b24', '#73401f', '#62361a', '#532d16', '#452513', '#3a1f10'].map(
  (hex) => new THREE.Color(hex)
);

function buildRockGeometry() {
  const segs = 44;
  const rand = mulberry32(7);
  const positions: number[] = [];
  const ringStart: number[] = [];
  ROCK_PROFILE.forEach((ring, level) => {
    ringStart.push(positions.length / 3);
    for (let j = 0; j < segs; j++) {
      const a = ((j + (level % 2) * 0.5) / segs) * Math.PI * 2;
      const n = fbm(Math.cos(a) * 2.4 + level * 1.7, Math.sin(a) * 2.4 - level * 0.9) - 0.5;
      const terrace = level > 1 && level % 2 === 1 ? 0.965 : 1; // 段々の張り出し
      const r = ring.r * terrace * (1 + n * ring.jitter * 2 + (rand() - 0.5) * ring.jitter * 0.4);
      const y = ring.y + (level > 1 ? (rand() - 0.5) * 0.22 : 0);
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
    }
  });
  const tipIndex = positions.length / 3;
  positions.push(0.15, ROCK_TIP_Y, -0.1);

  const indices: number[] = [];
  for (let level = 0; level < ROCK_PROFILE.length - 1; level++) {
    const top = ringStart[level];
    const bottom = ringStart[level + 1];
    const shifted = (level + 1) % 2 === 1; // 下段リングが半分ずれているか
    for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % segs;
      if (shifted) {
        indices.push(top + j, top + j2, bottom + j);
        indices.push(top + j2, bottom + j2, bottom + j);
      } else {
        indices.push(top + j, top + j2, bottom + ((j - 1 + segs) % segs));
        indices.push(top + j2, bottom + j, bottom + ((j - 1 + segs) % segs));
      }
    }
  }
  const last = ringStart[ROCK_PROFILE.length - 1];
  for (let j = 0; j < segs; j++) {
    indices.push(last + j, last + ((j + 1) % segs), tipIndex);
  }

  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  indexed.setIndex(indices);
  const geo = indexed.toNonIndexed();
  indexed.dispose();

  // 面ごとに地層色＋わずかな明暗のばらつき（ローポリの岩肌）
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const span = ROCK_PROFILE[0].y - ROCK_TIP_Y;
  for (let f = 0; f < pos.count; f += 3) {
    const cy = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3;
    const cx = (pos.getX(f) + pos.getX(f + 1) + pos.getX(f + 2)) / 3;
    const cz = (pos.getZ(f) + pos.getZ(f + 1) + pos.getZ(f + 2)) / 3;
    const t = (ROCK_PROFILE[0].y - cy) / span + (fbm(cx * 0.6, cz * 0.6) - 0.5) * 0.12;
    const idx = THREE.MathUtils.clamp(t * (ROCK_STRATA.length - 1), 0, ROCK_STRATA.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.min(ROCK_STRATA.length - 1, lo + 1);
    c.copy(ROCK_STRATA[lo]).lerp(ROCK_STRATA[hi], smoothstep(0.35, 0.65, idx - lo));
    c.multiplyScalar(0.9 + rand() * 0.18);
    for (let k = 0; k < 3; k++) {
      colors[(f + k) * 3] = c.r;
      colors[(f + k) * 3 + 1] = c.g;
      colors[(f + k) * 3 + 2] = c.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// 草むらを置かない場所（道・池・小物・建物の足元）
function isTuftBlocked(x: number, z: number) {
  const r = Math.hypot(x, z);
  if (r > 6.45) return true;
  if (distanceToPath(x, z) < 0.75) return true;
  if (Math.hypot(x - POND_CENTER[0], z - POND_CENTER[1]) < POND_BASIN_RADIUS) return true;
  // 池から滝の落ち口への小川
  const along = x * Math.cos(WATERFALL_ANGLE) + z * Math.sin(WATERFALL_ANGLE);
  const across = -x * Math.sin(WATERFALL_ANGLE) + z * Math.cos(WATERFALL_ANGLE);
  if (along > 5 && Math.abs(across) < 1.1) return true;
  if (x > -1.1 && x < 3.4 && z > -5.0 && z < -2.35) return true; // 納屋・サイロ
  const blockers: [number, number, number][] = [
    [-2.25, -3.55, 0.95], // 風車
    [-4.85, 2.35, 1.35], // 干し草
    [-4.25, 3.65, 0.85], // エサ箱
    [-2.95, 4.45, 1.25], // 水飲み桶
    [2.25, 5.55, 0.55], // 看板
    [-5.35, -0.35, 0.7], // 切り株
  ];
  return blockers.some(([bx, bz, br]) => Math.hypot(x - bx, z - bz) < br);
}

function buildGrassTuftGeometry() {
  const blades = [
    { x: 0, z: 0, h: 0.24, lean: [0.12, 0.04] },
    { x: 0.05, z: 0.03, h: 0.18, lean: [0.35, 0.25] },
    { x: -0.05, z: 0.02, h: 0.17, lean: [-0.3, 0.2] },
    { x: 0.01, z: -0.05, h: 0.16, lean: [0.05, -0.35] },
  ].map((b) => {
    const g = new THREE.ConeGeometry(0.035, b.h, 3);
    g.translate(0, b.h / 2, 0);
    g.rotateX(b.lean[1]);
    g.rotateZ(-b.lean[0]);
    g.translate(b.x, 0, b.z);
    return g;
  });
  const merged = mergeGeometries(blades);
  blades.forEach((g) => g.dispose());
  return merged;
}

let cachedGrassTuftGeometry: THREE.BufferGeometry | null = null;
function getCachedGrassTuftGeometry() {
  if (!cachedGrassTuftGeometry) {
    cachedGrassTuftGeometry = buildGrassTuftGeometry();
  }
  return cachedGrassTuftGeometry;
}

type GrassTuftItem = { x: number; z: number; s: number; rot: number; shade: number };
let cachedGrassTufts: GrassTuftItem[] | null = null;
function getCachedGrassTufts(): GrassTuftItem[] {
  if (cachedGrassTufts) return cachedGrassTufts;
  const rand = mulberry32(21);
  const list: GrassTuftItem[] = [];
  let guard = 0;
  while (list.length < 360 && guard++ < 6000) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 6.45;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (isTuftBlocked(x, z)) continue;
    // まだら状に密集させる（ノイズの濃い所に多め）
    if (fbm(x * 0.7 + 3, z * 0.7 - 2) < 0.38 + rand() * 0.22) continue;
    list.push({ x, z, s: 0.75 + rand() * 0.65, rot: rand() * Math.PI * 2, shade: rand() });
  }
  cachedGrassTufts = list;
  return list;
}

function GrassTufts() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => getCachedGrassTuftGeometry(), []);
  const tufts = useMemo(() => getCachedGrassTufts(), []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const c = new THREE.Color();
    const dark = new THREE.Color('#23803a');
    const light = new THREE.Color('#6cc944');
    tufts.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      pos.set(t.x, terrainHeight(t.x, t.z) - 0.01, t.z);
      scale.set(t.s, t.s, t.s);
      m.compose(pos, q, scale);
      mesh.setMatrixAt(i, m);
      groundColor(t.x, t.z, c).lerp(t.shade > 0.5 ? light : dark, 0.45);
      mesh.setColorAt(i, c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [tufts]);

  return (
    <instancedMesh ref={meshRef} args={[geometry, undefined, tufts.length]} castShadow>
      <meshStandardMaterial roughness={0.9} />
    </instancedMesh>
  );
}

let cachedGroundGeometry: THREE.BufferGeometry | null = null;
function getCachedGroundGeometry() {
  if (!cachedGroundGeometry) {
    cachedGroundGeometry = buildGroundGeometry();
  }
  return cachedGroundGeometry;
}

let cachedGrassLipGeometry: THREE.BufferGeometry | null = null;
function getCachedGrassLipGeometry() {
  if (!cachedGrassLipGeometry) {
    cachedGrassLipGeometry = buildGrassLipGeometry();
  }
  return cachedGrassLipGeometry;
}

// 浮島の .glb の底の高さ。モデル（横幅 0.992）の芝生の上面は底から 0.72 なので、
// 広げた後の芝生の上面が地面より少し下に来るようにそろえる
const ISLAND_BASE_Y =
  GROUND_Y - (0.72 / 0.992) * RANCH_MODELS.islandBase.height * RANCH_MODELS.islandBase.scaleY - 0.1;

/** 浮島の .glb が読み込めなかったときだけ地層の岩盤ジオメトリを生成する */
function FallbackIslandRock() {
  const rock = useMemo(() => buildRockGeometry(), []);
  useEffect(() => () => rock.dispose(), [rock]);
  return (
    <group position={[0, -ISLAND_BASE_Y, 0]}>
      {/* 地層の岩盤 */}
      <mesh geometry={rock}>
        <meshStandardMaterial vertexColors roughness={0.97} flatShading />
      </mesh>
      {/* 岩盤側面から張り出すゴツゴツした岩塊（シルエットのアクセント） */}
      {[
        { pos: [-4.55, -1.45, 3.35] as [number, number, number], r: 1.05, c: '#95582c' },
        { pos: [2.1, -1.75, 5.0] as [number, number, number], r: 0.95, c: '#844b24' },
        { pos: [-2.4, -3.0, 2.55] as [number, number, number], r: 0.9, c: '#62361a' },
        { pos: [-4.1, -2.1, -2.9] as [number, number, number], r: 1.0, c: '#73401f' },
        { pos: [0.7, -3.75, 1.75] as [number, number, number], r: 0.75, c: '#532d16' },
      ].map((rockItem, idx) => (
        <mesh
          key={idx}
          position={rockItem.pos}
          rotation={[idx * 0.4, idx * 0.7, idx * 0.25]}
          scale={[1, 0.78, 1]}
        >
          <dodecahedronGeometry args={[rockItem.r, 0]} />
          <meshStandardMaterial color={rockItem.c} roughness={0.95} flatShading />
        </mesh>
      ))}
    </group>
  );
}

function IslandTerrain() {
  const ground = useMemo(() => getCachedGroundGeometry(), []);
  const lip = useMemo(() => getCachedGrassLipGeometry(), []);

  return (
    <group>
      {/* 芝生の上面（色ムラ・土の小道・奥の丘を1枚で表現） */}
      <mesh geometry={ground} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.95} />
      </mesh>
      {/* 縁から垂れる芝生（地面と下の岩盤の境目をふさぐ） */}
      <mesh geometry={lip}>
        <meshStandardMaterial color="#4c9a3c" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      {/* 下の岩盤と縁から垂れる草（浮島の .glb）。上面より少し下げて芝生の下に隠す。
          読み込めないときは、コードで作った地層の岩盤・垂れる芝生・張り出す岩を出す */}
      <group position={[0, ISLAND_BASE_Y, 0]}>
        <FittedGlb
          spec={RANCH_MODELS.islandBase}
          castShadow={false}
          cloneMaterials={false}
          fallback={<FallbackIslandRock />}
        />
      </group>
      <GrassTufts />
    </group>
  );
}

interface MergedRanchDecorGeometries {
  stonesMain: THREE.BufferGeometry;
  stonesSub: THREE.BufferGeometry;
  fencePostsBody: THREE.BufferGeometry;
  fencePostsCap: THREE.BufferGeometry;
  fenceRailsUpper: THREE.BufferGeometry;
  fenceRailsLower: THREE.BufferGeometry;
  cloverLeaves: THREE.BufferGeometry;
  flowerBlossoms: THREE.BufferGeometry;
}

let cachedRanchDecorGeometries: MergedRanchDecorGeometries | null = null;

function getCachedRanchDecorGeometries(): MergedRanchDecorGeometries {
  if (cachedRanchDecorGeometries) return cachedRanchDecorGeometries;

  // 1. 飛び石＆砂利道（20メッシュ → 2メッシュ）
  const stones = [
    { pos: [0.42, 0.256, -2.05] as [number, number, number], r: 0.34 },
    { pos: [0.34, 0.256, -1.15] as [number, number, number], r: 0.36 },
    { pos: [0.24, 0.256, -0.2] as [number, number, number], r: 0.34 },
    { pos: [0.16, 0.256, 0.75] as [number, number, number], r: 0.38 },
    { pos: [0.1, 0.256, 1.7] as [number, number, number], r: 0.34 },
    { pos: [0.06, 0.256, 2.7] as [number, number, number], r: 0.37 },
    { pos: [0.03, 0.256, 3.7] as [number, number, number], r: 0.35 },
    { pos: [0.01, 0.256, 4.7] as [number, number, number], r: 0.4 },
    { pos: [0.0, 0.256, 5.65] as [number, number, number], r: 0.38 },
    { pos: [0.0, 0.256, 6.45] as [number, number, number], r: 0.34 },
  ];
  const stonesMainParts: THREE.BufferGeometry[] = [];
  const stonesSubParts: THREE.BufferGeometry[] = [];
  const parentMat = new THREE.Matrix4();
  const childMat = new THREE.Matrix4();
  const combinedMat = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const upAxis = new THREE.Vector3(0, 1, 0);
  const vPos = new THREE.Vector3();
  const vScale = new THREE.Vector3();

  stones.forEach((stone, idx) => {
    quat.setFromAxisAngle(upAxis, idx * 0.9);
    vPos.set(...stone.pos);
    vScale.set(1, 1, 1);
    parentMat.compose(vPos, quat, vScale);

    const gMain = new THREE.DodecahedronGeometry(stone.r * 0.92, 0);
    childMat.compose(new THREE.Vector3(0, -0.005, 0), new THREE.Quaternion(), new THREE.Vector3(1, 0.22, 0.82));
    combinedMat.multiplyMatrices(parentMat, childMat);
    gMain.applyMatrix4(combinedMat);
    stonesMainParts.push(gMain);

    const gSub = new THREE.DodecahedronGeometry(0.1, 0);
    childMat.compose(new THREE.Vector3(stone.r * 0.95, -0.01, 0.16), new THREE.Quaternion(), new THREE.Vector3(1, 0.3, 1));
    combinedMat.multiplyMatrices(parentMat, childMat);
    gSub.applyMatrix4(combinedMat);
    stonesSubParts.push(gSub);
  });

  // 2. 白木2段フェンス（100メッシュ → 4メッシュ）
  const count = 30;
  const radius = 6.68;
  const activeIndices = new Set<number>();
  const posts: { idx: number; pos: [number, number, number]; angle: number }[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    if ((a > 1.34 && a < 1.8) || (a > 0.38 && a < 0.78)) continue;
    activeIndices.add(i);
    posts.push({
      idx: i,
      pos: [Math.cos(a) * radius, 0.52, Math.sin(a) * radius],
      angle: -a,
    });
  }

  const postBodyParts: THREE.BufferGeometry[] = [];
  const postCapParts: THREE.BufferGeometry[] = [];
  for (const item of posts) {
    quat.setFromAxisAngle(upAxis, item.angle);
    vPos.set(...item.pos);
    vScale.set(1, 1, 1);
    parentMat.compose(vPos, quat, vScale);

    const body = new THREE.BoxGeometry(0.16, 0.64, 0.16);
    body.applyMatrix4(parentMat);
    postBodyParts.push(body);

    const cap = new THREE.BoxGeometry(0.2, 0.06, 0.2);
    cap.translate(0, 0.35, 0);
    cap.applyMatrix4(parentMat);
    postCapParts.push(cap);
  }

  const railUpperParts: THREE.BufferGeometry[] = [];
  const railLowerParts: THREE.BufferGeometry[] = [];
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
    quat.setFromAxisAngle(upAxis, -Math.atan2(dz, dx));
    vPos.set((x1 + x2) / 2, 0.52, (z1 + z2) / 2);
    vScale.set(1, 1, 1);
    parentMat.compose(vPos, quat, vScale);

    const upper = new THREE.BoxGeometry(length + 0.06, 0.09, 0.065);
    upper.translate(0, 0.16, 0);
    upper.applyMatrix4(parentMat);
    railUpperParts.push(upper);

    const lower = new THREE.BoxGeometry(length + 0.06, 0.09, 0.065);
    lower.translate(0, -0.08, 0);
    lower.applyMatrix4(parentMat);
    railLowerParts.push(lower);
  }

  // 3. シロツメクサ・タンポポ・野花パッチ（61メッシュ → 2メッシュ）
  const flowerPatches: {
    center: [number, number, number];
    blossoms: { off: [number, number]; color: string; size?: number }[];
  }[] = [
    {
      center: [-3.65, 0.26, 0.45],
      blossoms: [
        { off: [-0.26, 0.1], color: '#ffffff', size: 0.09 },
        { off: [0.12, -0.16], color: '#fde047', size: 0.105 },
        { off: [0.26, 0.16], color: '#ffffff', size: 0.085 },
        { off: [-0.04, 0.24], color: '#facc15', size: 0.1 },
        { off: [-0.15, -0.18], color: '#ffffff', size: 0.08 },
      ],
    },
    {
      center: [1.35, 0.26, 2.75],
      blossoms: [
        { off: [-0.22, -0.08], color: '#fde047', size: 0.105 },
        { off: [0.16, 0.12], color: '#ffffff', size: 0.09 },
        { off: [-0.02, 0.22], color: '#ffffff', size: 0.085 },
        { off: [0.25, -0.14], color: '#facc15', size: 0.1 },
      ],
    },
    {
      center: [3.75, 0.26, -0.65],
      blossoms: [
        { off: [-0.2, 0.12], color: '#ffffff', size: 0.09 },
        { off: [0.18, -0.1], color: '#fde047', size: 0.105 },
        { off: [0.05, 0.2], color: '#ffffff', size: 0.085 },
        { off: [-0.14, -0.16], color: '#f43f5e', size: 0.09 },
      ],
    },
    {
      center: [-1.55, 0.26, 4.55],
      blossoms: [
        { off: [-0.24, -0.05], color: '#ffffff', size: 0.09 },
        { off: [0.1, 0.16], color: '#fde047', size: 0.105 },
        { off: [0.26, -0.14], color: '#ffffff', size: 0.085 },
        { off: [-0.08, 0.22], color: '#f472b6', size: 0.09 },
      ],
    },
    {
      center: [-2.25, 0.26, -1.95],
      blossoms: [
        { off: [-0.18, 0.1], color: '#ffffff', size: 0.09 },
        { off: [0.2, -0.08], color: '#fde047', size: 0.105 },
        { off: [0.02, -0.22], color: '#ffffff', size: 0.085 },
      ],
    },
    {
      center: [2.95, 0.26, 4.25],
      blossoms: [
        { off: [-0.18, 0.12], color: '#fde047', size: 0.105 },
        { off: [0.18, 0.08], color: '#ffffff', size: 0.09 },
        { off: [0.0, -0.18], color: '#ffffff', size: 0.085 },
        { off: [0.24, -0.12], color: '#f43f5e', size: 0.09 },
      ],
    },
    {
      center: [-0.95, 0.26, 1.25],
      blossoms: [
        { off: [-0.2, 0.08], color: '#ffffff', size: 0.085 },
        { off: [0.14, -0.1], color: '#fde047', size: 0.1 },
        { off: [0.04, 0.18], color: '#ffffff', size: 0.08 },
      ],
    },
    {
      center: [1.55, 0.26, -0.45],
      blossoms: [
        { off: [-0.16, -0.08], color: '#ffffff', size: 0.085 },
        { off: [0.18, 0.1], color: '#facc15', size: 0.1 },
        { off: [-0.04, 0.18], color: '#ffffff', size: 0.085 },
      ],
    },
    {
      center: [-4.65, 0.26, 0.85],
      blossoms: [
        { off: [-0.18, 0.12], color: '#fde047', size: 0.1 },
        { off: [0.16, -0.08], color: '#ffffff', size: 0.09 },
        { off: [0.02, 0.2], color: '#ffffff', size: 0.085 },
      ],
    },
  ];

  const cloverParts: THREE.BufferGeometry[] = [];
  const blossomParts: THREE.BufferGeometry[] = [];
  const colorScratch = new THREE.Color();
  flowerPatches.forEach((patch, idx) => {
    const [cx, cy, cz] = patch.center;
    for (const ang of [0, 2.1, 4.2]) {
      const leaf = new THREE.SphereGeometry(0.13, 7, 5);
      leaf.scale(1, 0.35, 1);
      leaf.translate(cx + Math.cos(ang + idx) * 0.14, cy + 0.02, cz + Math.sin(ang + idx) * 0.14);
      cloverParts.push(leaf);
    }
    for (const b of patch.blossoms) {
      const sphere = new THREE.SphereGeometry(b.size ?? 0.095, 7, 7);
      sphere.translate(cx + b.off[0], cy + 0.08, cz + b.off[1]);
      colorScratch.set(b.color);
      const vCount = sphere.getAttribute('position').count;
      const colors = new Float32Array(vCount * 3);
      for (let i = 0; i < vCount; i++) {
        colors[i * 3] = colorScratch.r;
        colors[i * 3 + 1] = colorScratch.g;
        colors[i * 3 + 2] = colorScratch.b;
      }
      sphere.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      blossomParts.push(sphere);
    }
  });

  const mergeAndDispose = (parts: THREE.BufferGeometry[]) => {
    const merged = mergeGeometries(parts);
    parts.forEach((g) => g.dispose());
    return merged;
  };

  cachedRanchDecorGeometries = {
    stonesMain: mergeAndDispose(stonesMainParts),
    stonesSub: mergeAndDispose(stonesSubParts),
    fencePostsBody: mergeAndDispose(postBodyParts),
    fencePostsCap: mergeAndDispose(postCapParts),
    fenceRailsUpper: mergeAndDispose(railUpperParts),
    fenceRailsLower: mergeAndDispose(railLowerParts),
    cloverLeaves: mergeAndDispose(cloverParts),
    flowerBlossoms: mergeAndDispose(blossomParts),
  };
  return cachedRanchDecorGeometries;
}

const FloatingIslandEnvironment = React.memo(function FloatingIslandEnvironment() {
  const decor = useMemo(() => getCachedRanchDecorGeometries(), []);

  const trees: { pos: [number, number, number]; scale: number; withFruit?: boolean }[] = [
    { pos: [-5.25, 0.24, -2.55], scale: 1.24, withFruit: true },
    { pos: [5.15, 0.24, -2.55], scale: 1.18 },
    { pos: [-5.35, 0.24, 1.05], scale: 0.98 },
    { pos: [-3.85, 0.36, -4.45], scale: 1.08 },
    { pos: [3.85, 0.36, -4.35], scale: 1.0, withFruit: true },
    { pos: [4.95, 0.24, -0.75], scale: 0.92 },
  ];

  return (
    <group>
      {/* コード生成の地形：芝生の上面・丘・土の小道・垂れる芝・地層の岩盤・草むら */}
      <IslandTerrain />

      {/* 周囲に浮かぶ小さなミニ浮遊岩島 */}
      <RanchProp model={RANCH_MODELS.floatingIslandLarge} position={[-8.25, -0.75, -1.45]} fallback={<>
        <mesh>
          <dodecahedronGeometry args={[0.72, 0]} />
          <meshStandardMaterial color="#78350f" roughness={0.95} flatShading />
        </mesh>
        <mesh position={[0, 0.46, 0]}>
          <cylinderGeometry args={[0.6, 0.5, 0.18, 8]} />
          <meshStandardMaterial color="#4ade80" roughness={0.85} />
        </mesh>
      </>} />
      <RanchProp model={RANCH_MODELS.floatingIslandSmall} position={[8.35, -0.55, -1.75]} fallback={<>
        <mesh>
          <dodecahedronGeometry args={[0.6, 0]} />
          <meshStandardMaterial color="#92400e" roughness={0.95} flatShading />
        </mesh>
        <mesh position={[0, 0.38, 0]}>
          <cylinderGeometry args={[0.48, 0.4, 0.16, 8]} />
          <meshStandardMaterial color="#4ade80" roughness={0.85} />
        </mesh>
      </>} />
      <mesh position={[-5.1, -3.35, 3.1]} rotation={[0.5, 0.3, 0.1]}>
        <dodecahedronGeometry args={[0.48, 0]} />
        <meshStandardMaterial color="#6b5d4a" roughness={0.95} flatShading />
      </mesh>

      {/* 王道の赤い牧場納屋（バーン）＆ 隣接サイロ ＋ 回転する木製の風車 */}
      <RedRanchBarnAndSilo />
      <WoodenWindmill position={[-2.25, 0.58, -3.55]} />

      {/* 飼育エリア：干草ロール＆エサ箱＆水飲み桶＆ミルク缶 */}
      <HayBalesAndTrough />

      {/* 木の案内看板＆切り株 */}
      <RanchSignpostAndStump />

      {/* 池 ＋ 島の縁から岩盤沿いに流れ落ちる幅広の3D滝 */}
      <PondAndWaterfall />

      {/* 牧場納屋の大扉前から入口ゲートへ続く飛び石＆砂利道（Draw Call削減のため統合済み） */}
      <mesh geometry={decor.stonesMain} receiveShadow>
        <meshStandardMaterial color="#e7e5e4" roughness={0.9} flatShading />
      </mesh>
      <mesh geometry={decor.stonesSub}>
        <meshStandardMaterial color="#d6d3d1" roughness={0.95} flatShading />
      </mesh>

      {/* 牧場らしい明るい白木2段フェンス（Draw Call削減のため統合済み） */}
      <mesh geometry={decor.fencePostsBody} castShadow>
        <meshStandardMaterial color="#f8f2e4" roughness={0.78} />
      </mesh>
      <mesh geometry={decor.fencePostsCap}>
        <meshStandardMaterial color="#e7d9bc" roughness={0.75} />
      </mesh>
      <mesh geometry={decor.fenceRailsUpper} castShadow>
        <meshStandardMaterial color="#fffdf7" roughness={0.74} />
      </mesh>
      <mesh geometry={decor.fenceRailsLower} castShadow>
        <meshStandardMaterial color="#f3e8d2" roughness={0.76} />
      </mesh>

      {/* 入口のアーチ（柵の切れ目） */}
      <RanchProp model={RANCH_MODELS.entranceArch} position={[0, GROUND_Y - 0.02, 6.66]} />

      {/* シロツメクサ・タンポポ・野花パッチ（Draw Call削減のため統合済み） */}
      <mesh geometry={decor.cloverLeaves}>
        <meshStandardMaterial color="#2f9a48" roughness={0.85} />
      </mesh>
      <mesh geometry={decor.flowerBlossoms}>
        <meshStandardMaterial vertexColors roughness={0.5} />
      </mesh>

      {/* 丸みのある絵本風の木々 */}
      {/* 木（.glb）。同じ形が並ばないように1本ずつ向きを変える。読み込めないときは図形の木 */}
      {trees.map((tree, idx) => (
        <group
          key={idx}
          position={[tree.pos[0], terrainHeight(tree.pos[0], tree.pos[2]), tree.pos[2]]}
          rotation={[0, idx * 1.37, 0]}
          scale={tree.scale}
        >
          <FittedGlb
            spec={RANCH_MODELS.tree}
            cloneMaterials={false}
            fallback={
              <group rotation={[0, -idx * 1.37, 0]}>
                <StorybookTree position={[0, 0, 0]} withFruit={tree.withFruit} />
              </group>
            }
          />
        </group>
      ))}
    </group>
  );
});

// 浮遊島全体（島＋モンスター）をゆっくり上下に浮遊させるリグ
function FloatingIslandRig({
  monsters,
  selectedId,
  activeSpeech,
  onNextSpeech,
  onSelectMonster,
  onOpenEscapeLetter,
  onOrbitLockChange,
  feedingEffect,
}: {
  monsters: RanchMonster[];
  selectedId: string;
  activeSpeech?: RanchWordItem | null;
  onNextSpeech?: () => void;
  onSelectMonster: (id: string) => void;
  onOpenEscapeLetter?: (monsterId: string) => void;
  onOrbitLockChange: (locked: boolean) => void;
  feedingEffect?: RanchFeedingEffect | null;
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
      {monsters.slice(0, ISLAND_POSITIONS.length).map((monster, idx) =>
        monster.state === 'gone' ? (
          <EscapeLetterSpot
            key={`${monster.id}-gone`}
            monster={monster}
            basePosition={ISLAND_POSITIONS[idx]}
            selected={monster.id === selectedId}
            index={idx}
            onSelect={() => onSelectMonster(monster.id)}
            onOpenEscapeLetter={onOpenEscapeLetter}
          />
        ) : (
          <RanchMonsterActor
            key={monster.id}
            monster={monster}
            basePosition={ISLAND_POSITIONS[idx]}
            selected={monster.id === selectedId}
            index={idx}
            activeSpeech={monster.id === selectedId ? activeSpeech : null}
            onNextSpeech={onNextSpeech}
            onSelect={() => onSelectMonster(monster.id)}
            onOrbitLockChange={onOrbitLockChange}
            islandRef={islandRef}
            feedingEffect={feedingEffect}
          />
        )
      )}
    </group>
  );
}

export const RanchDioramaScene = React.memo(function RanchDioramaScene({
  monsters,
  selectedId,
  activeSpeech,
  onNextSpeech,
  onSelectMonster,
  onOpenEscapeLetter,
  feedingEffect,
}: {
  monsters: RanchMonster[];
  selectedId: string;
  activeSpeech?: RanchWordItem | null;
  onNextSpeech?: () => void;
  onSelectMonster: (id: string) => void;
  onOpenEscapeLetter?: (monsterId: string) => void;
  feedingEffect?: RanchFeedingEffect | null;
}) {
  const [orbitLocked, setOrbitLocked] = useState(false);
  const orbitRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);

  const handleOrbitLockChange = useCallback((locked: boolean) => {
    if (orbitRef.current) {
      orbitRef.current.enabled = !locked;
    }
    setOrbitLocked(locked);
  }, []);

  return (
    <Canvas
      shadows
      dpr={[1, 1.25]}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      style={{ background: 'transparent' }}
      camera={{ position: [2.1, 4.9, 13.8], fov: 40 }}
    >
      <fog attach="fog" args={['#bae6fd', 24, 48]} />

      <hemisphereLight args={['#e0f2fe', '#22c55e', 0.78]} />
      <ambientLight intensity={0.72} />
      <directionalLight
        castShadow
        position={[7, 12, 8]}
        intensity={1.36}
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
      />

      {/* 独立してゆっくり漂う大小の白い雲 */}
      <DriftingClouds />

      {/* 拡大した浮遊島本体＋赤い納屋・サイロ・風車・滝＋ドラッグ可能なモンスター群 */}
      <FloatingIslandRig
        monsters={monsters}
        selectedId={selectedId}
        activeSpeech={activeSpeech}
        onNextSpeech={onNextSpeech}
        onSelectMonster={onSelectMonster}
        onOpenEscapeLetter={onOpenEscapeLetter}
        onOrbitLockChange={handleOrbitLockChange}
        feedingEffect={feedingEffect}
      />

      <OrbitControls
        ref={orbitRef}
        enabled={!orbitLocked}
        target={[0.95, -1.2, 0.2]}
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        minDistance={8.5}
        maxDistance={22}
        maxPolarAngle={Math.PI / 1.85}
      />
    </Canvas>
  );
});
