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
| `mob_goblin.glb` / `mob_skeleton.glb` / `mob_mushroom.glb` | クイズ中の雑魚：ゴブリン・ガイコツ・キノコ |
| `mob_slime_green.glb` / `mob_slime_purple.glb` / `mob_slime_red.glb` | クイズ中の雑魚：スライム（緑・紫・赤） |

- 表示する高さ・位置は `src/components/three/bossModels.ts` で決めています。
  変えたら `src/components/three/battleCamera.ts` の `ENEMY_EXTENTS_3D.boss`（画面のどこに映るか）も測り直してください。
- 雑魚は `bossModels.ts` の `pickMobModel` で階ごとに選びます。ルームごとに順番をシャッフルするので、同じルームなら全員に同じ敵が見え、6階までは同じ敵が続けて出ません。
  雑魚の高さを変えたら `ENEMY_EXTENTS_3D.mob` も測り直してください。
- ボスの撃破時は、モデルの表面から色つきのキューブ破片を自動で作って崩します（`BossDefeatCrumble.tsx`）。
- `.glb` が読み込めないときは Three.js 製の簡易モデルを表示します。

## ステージ（`stage/`）

バトルのステージの置物です。そのルームのボスのテーマのステージを、雑魚戦から同じものを出します。
床（チェック柄）・背景色・点光源の色もテーマごとに `src/components/three/stageModels.ts` で決めています。

| 役割 | ファイル | 置き方 |
| --- | --- | --- |
| 柱 | `stage_<ボス>_pillar_web.glb` | 左右に4本 |
| 床の飾り | `stage_<ボス>_prop_web.glb` | 敵の左右に2個 |
| 奥の背景物 | `stage_<ボス>_back_web.glb` | 敵の後ろ |

- スライムだけ、石碑（`stage_slime_prop_web.glb`）を奥の背景物に、水たまりの岩（`stage_slime_back_web.glb`）を床の飾りに使っています。石碑は横を向いているので `rotationY` で回しています。
- 置く位置は `stageModels.ts` の `STAGE_PILLAR_PLACEMENTS` / `STAGE_PROP_PLACEMENTS` / `STAGE_BACK_PLACEMENT` です。敵が立つ中央（原点のまわり）は空けてください。
- 柱が読み込めないときは石柱＋松明の簡易モデル、飾りと背景物は出しません。
