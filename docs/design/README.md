# design — クラス別外部仕様（bmdir）

`docs/req/req.md` に基づく Chrome 拡張 **bmdir** の論理クラス単位の外部仕様一覧。リポジトリに実装がまだ無いため、要件に対応する責務境界として論理クラスを定義している。

| 文書 | クラス相当 | 主要要件 |
|------|------------|----------|
| [BookmarkEffectiveDateCalculator.md](./BookmarkEffectiveDateCalculator.md) | `BookmarkEffectiveDateCalculator` | 更新日時比較 |
| [FolderHierarchyDiagnostics.md](./FolderHierarchyDiagnostics.md) | `FolderHierarchyDiagnostics` | フォルダ階層構造の診断 |
| [FolderHierarchyMaintenance.md](./FolderHierarchyMaintenance.md) | `FolderHierarchyMaintenance` | フォルダ階層構造の保守 |
| [FolderOnlyCopyA.md](./FolderOnlyCopyA.md) | `FolderOnlyCopyA` | フォルダのみコピー A |
| [FolderOnlyCopyB.md](./FolderOnlyCopyB.md) | `FolderOnlyCopyB` | フォルダのみコピー B |
| [BookmarkFolderOperationRunner.md](./BookmarkFolderOperationRunner.md) | `BookmarkFolderOperationRunner` | 診断・タイムアウト・実行統括・キャンセル |
| [BookmarkFolderPopupUI.md](./BookmarkFolderPopupUI.md) | `BookmarkFolderPopupUI` | 拡張画面 UI |
