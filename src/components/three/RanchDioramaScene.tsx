'use client';

import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Billboard, OrbitControls, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { getBossAssetUrls } from '@/lib/bossAssets';
import { BossStyle, RanchMonster, RanchMotion } from '@/types';

const ISLAND_POSITIONS: [number, number, number][] = [
  [-1.85, 0.2, 1.05],
  [1.45, 0.2, 0.85],
  [-0.95, 0.2, -0.85],
  [1.65, 0.2, -0.9],
  [0.05, 0.2, 2.05],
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

function RanchMonsterActor({
  monster,
  basePosition,
  selected,
  index,
  onSelect,
}: {
  monster: RanchMonster;
  basePosition: [number, number, number];
  selected: boolean;
  index: number;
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
      // 基準位置の周辺を小さくのんびりお散歩
      actor.position.x = basePosition[0] + Math.sin(t * 0.55) * 0.28;
      actor.position.z = basePosition[2] + Math.cos(t * 0.45) * 0.22;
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
    </group>
  );
}

function DriftingClouds() {
  const cloudGroupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!cloudGroupRef.current) return;
    cloudGroupRef.current.rotation.y = state.clock.elapsedTime * 0.04;
  });

  const clouds: [number, number, number][] = [
    [-4.8, 4.4, -3.5],
    [4.4, 4.8, -2.5],
    [0.5, 4.9, -5.2],
  ];

  return (
    <group ref={cloudGroupRef}>
      {clouds.map(([x, y, z], idx) => (
        <group key={idx} position={[x, y, z]}>
          <mesh>
            <sphereGeometry args={[0.62, 10, 8]} />
            <meshStandardMaterial color="#ffffff" roughness={0.95} />
          </mesh>
          <mesh position={[0.52, -0.08, 0.1]}>
            <sphereGeometry args={[0.45, 10, 8]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.95} />
          </mesh>
          <mesh position={[-0.48, -0.1, -0.05]}>
            <sphereGeometry args={[0.42, 10, 8]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.95} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function FloatingIslandEnvironment() {
  const fencePosts = useMemo(() => {
    const posts: { pos: [number, number, number]; angle: number }[] = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      if (a > 1.0 && a < 2.1) continue; // 前面入口
      posts.push({
        pos: [Math.cos(a) * 4.05, 0.44, Math.sin(a) * 3.5],
        angle: -a + Math.PI / 2,
      });
    }
    return posts;
  }, []);

  const trees: { pos: [number, number, number]; scale: number }[] = [
    { pos: [-3.3, 0.2, -1.85], scale: 1.15 },
    { pos: [3.15, 0.2, -1.65], scale: 1.05 },
    { pos: [-3.05, 0.2, 1.85], scale: 0.9 },
    { pos: [-1.85, 0.4, -2.65], scale: 0.95 },
  ];

  const flowers: { pos: [number, number, number]; color: string }[] = [
    { pos: [-2.4, 0.24, 0.3], color: '#fb7185' },
    { pos: [-2.2, 0.24, 0.52], color: '#fde047' },
    { pos: [0.55, 0.24, 1.55], color: '#f472b6' },
    { pos: [0.82, 0.24, 1.35], color: '#fde047' },
    { pos: [2.4, 0.24, -0.1], color: '#fb923c' },
    { pos: [-0.2, 0.24, -1.35], color: '#fde047' },
  ];

  return (
    <group>
      {/* 青空に浮かぶ白い雲 */}
      <DriftingClouds />

      {/* ベース草原プレート */}
      <mesh receiveShadow position={[0, 0, 0]}>
        <cylinderGeometry args={[4.45, 4.15, 0.4, 28]} />
        <meshStandardMaterial color="#4ade80" roughness={0.85} />
      </mesh>
      {/* 内側の明るい芝生 */}
      <mesh receiveShadow position={[0, 0.03, 0.1]}>
        <cylinderGeometry args={[3.4, 3.4, 0.38, 24]} />
        <meshStandardMaterial color="#86efac" roughness={0.88} />
      </mesh>
      {/* 奥の小丘 */}
      <mesh receiveShadow position={[0.25, 0.3, -2.1]}>
        <cylinderGeometry args={[1.9, 2.35, 0.55, 18]} />
        <meshStandardMaterial color="#22c55e" roughness={0.88} />
      </mesh>

      {/* 土と岩の浮遊島下部 */}
      <mesh position={[0, -0.72, 0]}>
        <cylinderGeometry args={[4.05, 2.15, 1.1, 20]} />
        <meshStandardMaterial color="#92400e" roughness={0.95} />
      </mesh>
      <mesh position={[0, -1.45, 0]}>
        <coneGeometry args={[2.1, 1.15, 10]} />
        <meshStandardMaterial color="#78350f" roughness={0.95} />
      </mesh>
      {/* 周囲に浮かぶ小さな岩島 */}
      <mesh position={[-4.9, -0.45, -1.2]}>
        <dodecahedronGeometry args={[0.45, 0]} />
        <meshStandardMaterial color="#78350f" roughness={0.95} />
      </mesh>
      <mesh position={[4.85, -0.25, 0.9]}>
        <dodecahedronGeometry args={[0.38, 0]} />
        <meshStandardMaterial color="#92400e" roughness={0.95} />
      </mesh>

      {/* 小丘の上の三角屋根の牧場小屋 */}
      <group position={[0.35, 0.55, -2.25]}>
        {/* 壁 */}
        <mesh castShadow receiveShadow position={[0, 0.42, 0]}>
          <boxGeometry args={[1.35, 0.85, 1.15]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.8} />
        </mesh>
        {/* レンガ色の三角屋根 */}
        <mesh castShadow position={[0, 1.12, 0]} rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[1.1, 0.72, 4]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.75} />
        </mesh>
        {/* 煙突 */}
        <mesh castShadow position={[0.36, 1.28, -0.2]}>
          <boxGeometry args={[0.2, 0.45, 0.2]} />
          <meshStandardMaterial color="#78350f" roughness={0.85} />
        </mesh>
        {/* 木の扉 */}
        <mesh position={[0, 0.3, 0.59]}>
          <boxGeometry args={[0.38, 0.58, 0.06]} />
          <meshStandardMaterial color="#78350f" roughness={0.85} />
        </mesh>
      </group>

      {/* 青く澄んだ池 + 縁石 */}
      <group position={[2.45, 0.22, 1.65]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.92, 20]} />
          <meshStandardMaterial color="#38bdf8" roughness={0.18} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
          <ringGeometry args={[0.9, 1.05, 20]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.9} />
        </mesh>
      </group>

      {/* 踏み石の小道 */}
      {[
        [0.35, 0.22, -1.25],
        [0.25, 0.22, -0.5],
        [0.15, 0.22, 0.3],
        [0.05, 0.22, 1.15],
      ].map(([x, y, z], idx) => (
        <mesh key={idx} rotation={[-Math.PI / 2, 0, 0]} position={[x, y, z]}>
          <circleGeometry args={[0.24, 8]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.9} />
        </mesh>
      ))}

      {/* 白い木の柵 */}
      {fencePosts.map((item, idx) => (
        <group key={idx} position={item.pos} rotation={[0, item.angle, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.14, 0.56, 0.14]} />
            <meshStandardMaterial color="#fef9ec" roughness={0.7} />
          </mesh>
          <mesh position={[0.4, 0.1, 0]}>
            <boxGeometry args={[0.85, 0.08, 0.07]} />
            <meshStandardMaterial color="#fde68a" roughness={0.75} />
          </mesh>
        </group>
      ))}

      {/* 色とりどりの小さな花 */}
      {flowers.map((f, idx) => (
        <group key={idx} position={f.pos}>
          <mesh>
            <sphereGeometry args={[0.09, 6, 6]} />
            <meshStandardMaterial color={f.color} roughness={0.6} />
          </mesh>
        </group>
      ))}

      {/* 濃淡のあるローポリの木々 */}
      {trees.map(({ pos, scale }, idx) => (
        <group key={idx} position={pos} scale={scale}>
          <mesh castShadow position={[0, 0.38, 0]}>
            <cylinderGeometry args={[0.13, 0.18, 0.76, 8]} />
            <meshStandardMaterial color="#78350f" roughness={0.9} />
          </mesh>
          <mesh castShadow position={[0, 1.0, 0]}>
            <coneGeometry args={[0.58, 0.98, 8]} />
            <meshStandardMaterial color="#15803d" roughness={0.8} />
          </mesh>
          <mesh castShadow position={[0, 1.52, 0]}>
            <coneGeometry args={[0.42, 0.72, 8]} />
            <meshStandardMaterial color="#22c55e" roughness={0.8} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export const RanchDioramaScene = React.memo(function RanchDioramaScene({
  monsters,
  selectedId,
  onSelectMonster,
}: {
  monsters: RanchMonster[];
  selectedId: string;
  onSelectMonster: (id: string) => void;
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.25]}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      style={{ background: 'transparent' }}
      camera={{ position: [0, 4.9, 8.2], fov: 42 }}
    >
      <fog attach="fog" args={['#bae6fd', 16, 30]} />

      <hemisphereLight args={['#e0f2fe', '#22c55e', 0.65]} />
      <ambientLight intensity={0.65} />
      <directionalLight
        castShadow
        position={[5, 8, 5]}
        intensity={1.25}
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
      />

      <FloatingIslandEnvironment />

      {monsters.slice(0, ISLAND_POSITIONS.length).map((monster, idx) => (
        <RanchMonsterActor
          key={monster.id}
          monster={monster}
          basePosition={ISLAND_POSITIONS[idx]}
          selected={monster.id === selectedId}
          index={idx}
          onSelect={() => onSelectMonster(monster.id)}
        />
      ))}

      <OrbitControls
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        minDistance={4.8}
        maxDistance={12}
        maxPolarAngle={Math.PI / 2.15}
      />
    </Canvas>
  );
});
