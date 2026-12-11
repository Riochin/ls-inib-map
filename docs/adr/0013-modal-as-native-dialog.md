# ADR-0013: モーダルは `<dialog>` の `showModal()` で作り、背景クリックだけ自前で判定する

- 日付: 2026-12-11
- ステータス: Accepted
- 関連: [実装計画](../plans/2026-12-11-web-standards-refactor.md)、[MDN: `<dialog>`](https://developer.mozilla.org/ja/docs/Web/HTML/Element/dialog)、[MDN: `closedby`](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/dialog#closedby)

## 背景

- モーダルは5つある（店舗詳細・情報提供フォーム・要望フォーム・操作案内・絞り込みシート）。どれも `role="dialog"` の div を、黒い半透明のオーバーレイ div で包んで作っている。
- フォーカストラップ・Escape で閉じる・閉じたときのフォーカス復帰は、共通フック `use-modal-a11y.ts`（83 行）で自前に実装している。背景クリックはオーバーレイの `onClick` と、中身の `stopPropagation` で処理している。jsx-a11y の警告を抑える `eslint-disable` コメントが 4 つのモーダルに計 8 か所ある。
- 重なり順は z-index で決めている（操作案内 `z-30`、絞り込み `z-40/50`、詳細と要望フォーム `z-[60]`、情報提供フォーム `z-[70]`）。詳細の上に情報提供フォームを重ねるため、数字を手で揃えている。
- 対象ブラウザは Next.js 16 の既定（Chrome/Edge/Firefox 111、Safari 16.4）。`<dialog>` と `showModal()` は Safari 15.4 から使えるので、全対象で動く。
- 一方、背景クリックで閉じる標準の `closedby="any"` は Chrome 134・Firefox 141 にしかなく、Safari は未対応。利用者の多くは iPhone。

## 決定

モーダルは `<dialog>` を `showModal()` で開いて作る。背景クリックで閉じる処理だけは共通フック（`use-modal-dialog.ts`）に残す。

- フォーカストラップ・背景の操作不可・Escape で閉じる・重なり順は、ブラウザに任せる（`showModal()` で開いた要素は top layer に載り、後から開いたものが上に来る）
- 背景の色は `::backdrop`（Tailwind の `backdrop:`）で付ける。オーバーレイ用の div は作らない
- Escape などで閉じられたら `close` イベントを受けて `onClose` を呼び、表示の状態は今までどおり React 側が持つ
- 背景クリックは「クリックの対象が `<dialog>` 自身で、位置がその矩形の外」のときに閉じる

理由:

- 自前のフォーカストラップは、Tab 以外の移動（支援技術の仮想カーソルなど）で外に出られる。`showModal()` は背景を inert にするので漏れがない
- z-index の数字合わせが要らなくなり、モーダルを足すときに他のモーダルとの重なりを考えなくてよい
- jsx-a11y の抑止コメントが要らなくなる（クリック処理を JSX から外すため）

## 検討した選択肢

### 案B: 今の div ＋自前フックのまま

- 概要: 変えない
- 利点: 書き換えのリスクがない
- 欠点 / リスク: フォーカストラップの漏れと z-index の手合わせが残る。抑止コメントも残る
- 却下理由: 対象ブラウザの全部で標準機能が使え、自前で持ち続ける理由がない

### 案C: 背景クリックも `closedby="any"` に任せる

- 概要: 背景クリックの判定もブラウザに任せ、フックを持たない
- 利点: 自前のコードがほぼなくなる
- 欠点 / リスク: Safari では背景をタップしても閉じなくなる
- 却下理由: 利用者の多くが iPhone で、今できている操作ができなくなる

### 案D: Popover API（`popover` 属性）で作る

- 概要: `popover` で top layer に出す
- 利点: 背景クリックで閉じる（light dismiss）が Safari でも標準で動く
- 欠点 / リスク: 背景が inert にならず、フォーカストラップも付かない。モーダルとして読み上げられない
- 却下理由: 用途がポップアップ向けで、モーダルの要件を満たさない

## 影響

- 楽になる: モーダルを足すときは `<dialog>` に `useModalDialog` の ref を渡すだけで済む。重なり順を考えなくてよい
- 難しくなる: `<dialog>` の UA スタイル（`max-width` など）と Tailwind の preflight（`margin: 0`）を前提に配置を書く必要がある。`flex` を付けると閉じた状態でも表示されるので `open:flex` にする
- 見直しの目安: Safari が `closedby` に対応し、対象ブラウザがそこまで上がったら、背景クリックの自前判定を消して案C に寄せる
