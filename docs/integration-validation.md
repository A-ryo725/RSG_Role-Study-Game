# 基盤・認証の統合検証（2026-12-10）

## 変更と判断

- 最新main `5135eddf75176c908f6dce0fe0ba95f55b96270f` のクイズ機能と、基盤のFirebase依存を両方残した。
- Firebase 12.19.0が取り込むgRPCに対し、npm auditがHighを4件報告した。依存元への波及を含む件数で、4種類の独立した問題を意味しない。
- 利用者から安全性を優先する指示を受け、Firebaseを公式修正版13.5.0へ更新した。gRPCだけを依存指定範囲外へ上書きする案は、独自の上書きを保守し続ける必要があるため採用しなかった。
- 新版FirebaseはNode >=24.12.0を要求するため、package.jsonのenginesと.nvmrcを追加。検証用Node 24.24.0は公式配布元のSHA256と一致。システムのNode設定は変更していない。
- VercelのNode設定も24系に合わせる必要がある。チームメンバーはNode更新後にnpm ciで依存を再現する。
- 認証統合ではmainの空の初期ルーム・牧場を採用し、FirebaseのUID別保存と認証状態購読を維持する。

## 検証と限界

Firebase更新後の基盤・認証それぞれに対して型検査と本番ビルドを実行する。Auth Emulatorテストの最終結果は認証PRに記録する。

npm auditはFirebase 13.5.0へ更新後に0件。これは依存パッケージの既知問題の検査であり、API認可・Firestoreルール・実環境設定の安全性を証明しない。

本番ビルドはGoogle Fontsへの通信を必要とする。隔離コピーでは親ディレクトリにもlockfileがあるためNext.jsがworkspace rootの警告を出す。実Firebaseの資格情報を隔離コピーへコピーせず、環境変数未設定で検証する。

ローカルで取得済みのGit履歴25コミットについて、代表的なGoogle APIキー・GitHubトークン・PEM秘密鍵形式の検査は一致0件。未知の形式、未取得の履歴、外部設定、利用者の未コミット変更はこの結果に含まれない。

未確認：実Googleポップアップ、メール到達、ブラウザの永続化とゲストデータ維持、FirestoreルールのEmulator検証、実環境へのルール配置。

参考：[gRPCの証明書判定](https://github.com/advisories/GHSA-m9gg-hp2v-232j)、[gRPCのエラー情報漏えい](https://github.com/advisories/GHSA-f596-whhp-79r4)。
