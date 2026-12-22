---
id: drvfs-executable-bit-pollution-in-git
status: observation
priority: normal
scope: tooling/git-environment
confidence: medium
last_verified: 2026-12-22
evidence:
  - git diff showing spurious '100644 => 100755' mode changes after npm execution
source_docs: []
superseded_by: null
---

# WSL DrvFS 経由の Git コミットにおけるモード変更問題

## 適用条件

- WSL 環境から `/mnt/f/` のようにマウントされた Windows ドライブ上のファイルシステム（DrvFS）において、Node.js / npm スクリプトを実行した後 `git status` またはコミット内の差分を見る場合。

## 判断

- WSL 内部で npm を実行すると DrvFS のメタデータ処理の影響により、Git 上であらゆる `.ts`, `.js` ファイルに意図しない「実行権限（chmod +x）」が付与され、コミットログに大量の不要なモード変更（`100644 => 100755`）が入り込む現象が発生する。
- 見かけ上の変更（mode change）であり実体のソースコード内容は変わっていないため、速やかに除去する必要がある。

## 避けること

- 余計なモード変更を含んだままプッシュすること。これにより、他の開発者や CI 環境との間で Git の比較機能が乱れたり、不要な差分警告が出る可能性がある。
- 修正のためにファイルを再作成・書き換えすること。内容が変わらないのに差分を増やすことになる。

## 根拠

- MCP 機能のブランチ作成時に大量の `100644 => 100755` が検出されたため、その都度手作業で `git update-index --chmod=-x <file>` を適用し、さらに `git reset --soft HEAD~1` でコミット自体を組み直す必要があった。

## 再確認条件

- WSL 環境からネイティブ Linux ファイルシステム（例: ext4 上）にプロジェクトフォルダを移動した場合、この現象が解消されるか確認する。
