# 3Dモデル (.glb) 配置フォルダ

このフォルダに以下のファイル名で `.glb` モデルを配置すると、アプリ内のプロシージャル3Dキャラクターから自動的に差し替えて読み込まれます。

- `boss_dragon.glb` : バトル画面用の角張りボクセル風ドラゴン
- `ranch_dragon.glb` : 牧場・浄化後用の丸ちびドラゴン

※ 未配置の間は自動的に Three.js 製の軽量ローポリ／ボクセルモデルが表示されます。

## ボス撃破後のゆるキャラ

- `chibi_dragon.glb` : ドラゴンのゆるキャラ
- `chibi_slime.glb` : スライムのゆるキャラ

`src/components/three/ChibiGlbModel.tsx` の `CHIBI_GLBS` に登録した種類だけ GLB で表示します（未登録の種類はローポリのまま）。
