# 3Dモデル (.glb) 配置フォルダ

バトルのボスと、ボス撃破後に出てくるゆるキャラの 3D モデルです（TRELLIS.2 で作成、ボーンなし）。
どのモデルも Y が上・顔が +Z を向いている前提です。

| ファイル | 用途 |
| --- | --- |
| `boss_dragon.glb` | ボス：ドラゴン |
| `boss_golem.glb` | ボス：ゴーレム |
| `boss_slime.glb` | ボス：スライム |
| `boss_ghost.glb` | ボス：ゴースト |
| `chibi_dragon.glb` | 撃破後のゆるキャラ：ドラゴン |
| `chibi_slime.glb` | 撃破後のゆるキャラ：スライム |
| `chibi_golem.glb` | 撃破後のゆるキャラ：ゴーレム |
| `chibi_ghost.glb` | 撃破後のゆるキャラ：ゴースト |

- 表示する高さ・位置は `src/components/three/bossModels.ts` で決めています。
  変えたら `src/components/three/battleCamera.ts` の `ENEMY_EXTENTS_3D.boss`（画面のどこに映るか）も測り直してください。
- 撃破時は、モデルの表面から色つきのキューブ破片を自動で作って崩します（`BossDefeatCrumble.tsx`）。
- `.glb` が読み込めないときは Three.js 製の簡易モデルを表示します。
