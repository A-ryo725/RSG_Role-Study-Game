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

- スライムの石碑（`stage_slime_back_web.glb`）は横を向いているので `rotationY` で回しています。
- 置く位置は `stageModels.ts` の `STAGE_PILLAR_PLACEMENTS` / `STAGE_PROP_PLACEMENTS` / `STAGE_BACK_PLACEMENT` です。敵が立つ中央（原点のまわり）は空けてください。
- 柱が読み込めないときは石柱＋松明の簡易モデル、飾りと背景物は出しません。

## 牧場の島（`ranch/`）

牧場の島の小物です（TRELLIS.2 で作成）。大きさ・向きは `src/components/three/ranchModels.ts` で決めています。
読み込めないときは、`RanchDioramaScene.tsx` / `RanchPondWaterfall.tsx` にある図形の簡易モデルを同じ位置に出します。

| ファイル | 用途 | メモ |
| --- | --- | --- |
| `prop_barn_web.glb` | 赤い納屋 | |
| `prop_silo_web.glb` | サイロ | |
| `prop_windmill_tower_web.glb` | 風車の塔 | 羽根の軸の位置は `WINDMILL_HUB`（塔から測った値） |
| `prop_windmill_blades_web.glb` | 風車の羽根 | 寝かせた形なので、立てて軸のまわりに回す |
| `prop_hay_bales_web.glb` | 干草ロール | |
| `prop_feed_trough_web.glb` | エサ箱 | |
| `prop_water_trough_milk_can_web.glb` | 水飲み桶＋ミルク缶 | |
| `prop_signboard_web.glb` | 案内看板 | 板が +X を向いているので回す |
| `prop_tree_web.glb` | 木（6本） | 生成時に付いた背景の灰色の板は、色みのない三角形を消して取り除いた |
| `prop_tree_stump_web.glb` | 切り株＋きのこ | |
| `prop_sign_arch_web.glb` | 入口のアーチ | 手前の柵の切れ目 |
| `prop_floating_island_web.glb` | 島のまわりに浮かぶ小島／大きな島の下の岩盤 | 小島は大小2つ。岩盤は島の横幅まで広げて高さを半分にし、上面はコードの芝生で隠す |
| `prop_waterfall_cliff_web.glb` | 滝が流れる段々の崖 | 水路が +Z 向きなので島の外へ回す。滝の水の通り道（`RanchPondWaterfall.tsx` の `FALL_PATH`）はこの段に合わせてある |
| `prop_rock_circle_web.glb` | 滝つぼを囲む岩の輪 | 真ん中の穴に、コードで水面を張る |
| `prop_stone_pond_empty_web.glb` | 池の器（水なし） | 水はコード（シェーダー）で描く。小川の出口が -Z なので回す |
