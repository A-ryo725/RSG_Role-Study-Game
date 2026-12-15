# 雑魚の2D画像

2D表示（軽量2D）のバトルで出す雑魚の画像。3D表示と同じ敵に見えるよう、`public/models/mob_*.glb` と同じ見た目の絵を置く。

| ファイル名 | 敵 | 対応する3Dモデル |
|---|---|---|
| `mob_goblin.png` | ゴブリン | `models/mob_goblin.glb` |
| `mob_skeleton.png` | スケルトン | `models/mob_skeleton.glb` |
| `mob_mushroom.png` | マッシュルーム | `models/mob_mushroom.glb` |
| `mob_slime_green.png` | グリーンスライム | `models/mob_slime_green.glb` |
| `mob_slime_purple.png` | パープルスライム | `models/mob_slime_purple.glb` |
| `mob_slime_red.png` | レッドスライム | `models/mob_slime_red.glb` |

- 背景は透明のPNG。正方形（512×512 程度）で、キャラが中央に収まるようにする
- 画像がまだ無いときは、代わりに「？」のシルエットを出す（`src/components/battle/Mob2DImage.tsx`）
- 対応表は `src/components/three/bossModels.ts` の `MOB_MODELS`（`image2d`）
