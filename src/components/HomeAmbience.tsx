'use client';

import { usePathname } from 'next/navigation';
import { useAppStore } from '@/lib/appStore';
import { HomeBgm, RanchBgm } from '@/components/HomeBgm';
import { PanoramaBackground } from '@/components/PanoramaBackground';

/** ホームの背景と BGM を出す画面（ここを行き来しても背景と曲が途切れない） */
function isHomeAmbiencePath(pathname: string | null) {
  return pathname === '/' || pathname === '/raid';
}

/**
 * ホーム画面とレイド出撃準備画面で共有する背景（流れるパノラマ）と BGM。
 * レイアウトに置いて画面をまたいで生かしておき、ほかの画面（バトルなど）に移ったら BGM をフェードアウトする。
 * ボス牧場ではホームの曲の代わりに牧場の曲を流す。
 */
export function HomeAmbience() {
  const pathname = usePathname();
  const { soundEnabled } = useAppStore();
  const active = isHomeAmbiencePath(pathname);

  return (
    <>
      {active && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0">
          <PanoramaBackground />
        </div>
      )}
      {/* 音OFF・対象外の画面では鳴らさない（止めた位置から再開する） */}
      <HomeBgm enabled={soundEnabled && active} />
      {/* ボス牧場の BGM。牧場にいる間だけ読み込んでループ再生する（重い曲をほかの画面で読まない） */}
      {pathname === '/ranch' && <RanchBgm enabled={soundEnabled} />}
    </>
  );
}
