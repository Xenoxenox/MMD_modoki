---
id: webgpu-transient-power-spikes-cause-hard-reboots
status: verified
priority: high
scope: testing/hardware-environment
confidence: high
last_verified: 2026-12-22
evidence:
  - HWiNFO sensor logs (D:\modoki_261221.CSV, D:\modoki_261222.CSV)
  - Windows Event Log (Kernel-Power 41 with BugcheckCode=0, no minidump)
source_docs: []
superseded_by: null
---

# WebGPU レンダリングの瞬時電力サージとハードリセット防止

## 適用条件

- ローカル環境（特にデスクトップPC）で、WebGPU を多用する Electron アプリケーションや複雑な 3D シーンを実行・テストする場合。
- 実行中に予期しないフリーズや突然の再起動が発生し、OS やアプリケーションのログに明確なエラーが残らない場合。

## 判断

- 原因は、RX 7900 XT のようなハイクラス GPU が描画負荷時に生み出す「秒未満レベルの瞬間的な消費電力スパイク（SMU Power Spike）」が電源ユニットの過電流保護回路（OCP/OJP）を作動させている可能性が高いとみなす。
- 対策として、AMD Adrenalin 等のユーティリティから「GPU の最大クロック制限」または「電力上限（Power Limit）」を引き下げる設定を施し、CPU側も「最大プロセッサ状態 99%（ターボブースト無効化）」や PL1/PL2 の制限を行う。
- BIOS レベルで CPU の省電力設定や電力リミットを固めることが最も安定した回避策となる。

## 避けること

- クラッシュの原因をアプリ側のメモリリークやバグと断定し、不毛なデバッグを行うこと。BugcheckCode=0 の Kernel-Power 41 は純粋な物理的な電源断を表しているため、ソフトウェア起因のブルースクリーンとは区別して扱うこと。

## 根拠

- HWiNFO の CSV ログ解析により、再起動直前の瞬間ピークが約 491W に達していた事実を確認。
- GPU クロックおよび電力リミットを下げて再現実装したところ、一時的なピークが 234W 程度に抑えられ、同条件下での強制再起動事案が消滅したことを確認済み。

## 再確認条件

- 新しいローカルマシンや異なるモデル番号の GPU でテストを実行する場合、またテスト実行中に再び Kernel-Power 41 が記録された場合は、改めてセンサロギングを行い限界値を測定し直す。
