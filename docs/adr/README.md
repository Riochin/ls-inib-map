# ADR（設計判断の記録）

このアプリの設計判断を、1判断＝1ファイルで残す。「何を選んだか」より **「なぜ他の案を捨てたか」** を残すのが目的。
後から「どうしてこの持ち方なんだっけ」と迷ったとき、会話ログやPRを掘らずにここを読めば分かる状態を保つ。

## 書く対象

次のどれかに当たる判断は ADR にする。

- データの持ち方（型・フィールド・出どころの扱い）
- 層の分け方・責務の置き場所（どのファイルが何を担うか）
- 運用ルール（ワークフロー・レビューの通し方・公開範囲）
- UXの方針で、代替案を比べて捨てたもの

書かないもの: 実装の細部、一時的な作業手順、1ファイルで完結する命名。

## 書き方

1. [template.md](template.md) をコピーし、`NNNN-英語のスラッグ.md` で保存する（番号は4桁の連番）
2. 日付・ステータス・関連リンク（Issue / PR / 実装計画 / モック）を埋める
3. 検討した案は **最低2つ** 書く。却下理由を1行で言えない案は検討不足
4. 下の一覧に1行足す

ステータスの流れ: `Proposed`（提案・判断待ち）→ `Accepted`（採用）→ `Deprecated`（廃止）または `Superseded by ADR-NNNN`（置き換え）。
採用後に内容を変えるときは、上書きせず新しい ADR を書いて古いほうを `Superseded` にする。

実装計画（`docs/plans/`）からは該当 ADR を番号で参照する。計画は機能単位、ADR は判断単位。

## 一覧

| 番号 | タイトル | ステータス | 日付 |
|---|---|---|---|
| [0001](0001-record-design-decisions-as-adr.md) | 設計判断を ADR として記録する | Accepted | 2026-10-10 |
| [0002](0002-unlimited-machines-as-per-game-equipment.md) | 無制限台は「台の種類」としてゲーム別に持つ | Accepted | 2026-10-10 |
| [0003](0003-store-services-as-ternary-with-note.md) | クレジットサービス・貸切はゲーム別の三値＋ゲーム別の自由記述で持つ | Accepted | 2026-10-10 |
| [0004](0004-collapse-form-sections-by-fill-rate.md) | 提供フォームの折りたたみ対象は記入率で選ぶ | Accepted | 2026-10-10 |
| [0005](0005-store-attribute-registry.md) | 店舗属性の定義を1か所に集約する | Accepted | 2026-10-10 |
| [0006](0006-replace-kiro-specs-with-plan-mode.md) | kiro スペック駆動をやめ、plan mode＋ADR＋計画文書で進める | Accepted | 2026-10-10 |
| [0007](0007-dependency-updates-with-dependabot.md) | 依存パッケージの更新は Dependabot に任せる | Accepted | 2026-10-16 |
| [0008](0008-partial-update-per-official-site.md) | 公式サイトの片方が取れなくても、取れたサイトの分だけで店舗データを更新する | Accepted | 2026-11-17 |
| [0009](0009-override-count-baseline.md) | 台数の上書きに「その時点の公式台数」を添え、公式が変わったら上書きをやめる | Accepted | 2026-11-18 |
| [0010](0010-view-state-in-url-query.md) | 「何を見ているか」だけを URL クエリに載せ、静的生成のまま読み書きする | Accepted | 2026-12-11 |
| [0011](0011-descriptive-patch-pr-titles.md) | 告知なしの PR は、番号ではなく中身の分かる名前を付ける | Accepted | 2026-12-11 |
| [0012](0012-replace-eslint-with-oxlint-and-adopt-typescript-7.md) | lint を oxlint に置き換え、TypeScript 7 へ同時に上げる | Accepted | 2026-12-11 |
| [0013](0013-modal-as-native-dialog.md) | モーダルは `<dialog>` の `showModal()` で作り、背景クリックだけ自前で判定する | Accepted | 2026-12-11 |
| [0014](0014-auto-diagnose-ci-failures.md) | CI 失敗の原因は別ワークフローで Claude に調べさせ、Issue へのコメントだけに留める | Accepted | 2026-12-22 |
