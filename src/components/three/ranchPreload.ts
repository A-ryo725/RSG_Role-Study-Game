import type { BossStyle } from '../../types/index.ts';
import { CHIBI_MODELS } from './bossModels.ts';
import { RANCH_MODELS } from './ranchModels.ts';

// ==========================================
// ボス牧場の 3D シーン・モデルを先読みする軽量ヘルパー
// three 本体を直接 import しないため、ホーム画面などから呼んでも初期バンドルが肥大化しない
// ==========================================

/** 牧場で使う .glb の URL を重複なく列挙する（prop_floating_island_web.glb などの重複を除外） */
export function getUniqueRanchModelUrls(styles?: readonly BossStyle[]): string[] {
  const seen = new Set<string>();
  for (const spec of Object.values(RANCH_MODELS)) {
    seen.add(spec.url);
  }
  const targetStyles =
    styles && styles.length > 0
      ? styles
      : (Object.keys(CHIBI_MODELS) as BossStyle[]);
  for (const style of targetStyles) {
    const spec = CHIBI_MODELS[style];
    if (spec) seen.add(spec.url);
  }
  return Array.from(seen);
}

let sceneModulePromise: Promise<typeof import('./RanchDioramaScene')> | null = null;
const preloadedLinkUrls = new Set<string>();

/** RanchDioramaScene（three / R3F を含むチャンク）だけを先にダウンロードする */
export function preloadRanchSceneModule(): Promise<typeof import('./RanchDioramaScene')> | null {
  if (typeof window === 'undefined') return null;
  if (!sceneModulePromise) {
    sceneModulePromise = import('./RanchDioramaScene').catch((err) => {
      sceneModulePromise = null;
      throw err;
    });
  }
  return sceneModulePromise;
}

/** ブラウザに .glb の並列取得を先回りして伝える（JS チャンク読み込みと並行ダウンロードさせる） */
function injectGlbPreloadLinks(urls: readonly string[]): void {
  if (typeof document === 'undefined' || !document.head) return;
  for (const url of urls) {
    if (preloadedLinkUrls.has(url)) continue;
    preloadedLinkUrls.add(url);
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'fetch';
    link.href = url;
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  }
}

/** 牧場の 3D シーンチャンクと .glb モデル群を先読みする */
export function preloadRanchAssets(styles?: readonly BossStyle[]): void {
  if (typeof window === 'undefined') return;
  const urls = getUniqueRanchModelUrls(styles);
  injectGlbPreloadLinks(urls);
  const modPromise = preloadRanchSceneModule();
  if (modPromise) {
    modPromise
      .then((mod) => {
        mod.preloadRanchGlbs(urls);
      })
      .catch(() => {
        // 先読み失敗時は本番マウント時の通常読み込みに任せる
      });
  }
}
