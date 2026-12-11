# Web 標準への置き換え（リファクタ） 実装計画

> **位置づけ:** ここ数年で Baseline 入りした HTML / CSS / JS の機能で、自前実装や古い書き方を置き換えるリファクタの計画。見た目と操作は変えない（モーダルの重なり方だけは top layer に揃う）。手順の細部は実装中に詰める。

**Goal:** 自前のモーダル制御（フォーカストラップ・Escape・背景クリック・z-index の積み上げ）を `<dialog>` + `showModal()` に置き換え、`vh` や旧ベンダー指定・古い配列/文字列操作を現行の標準へ寄せる。

**Architecture:** `src/hooks/use-modal-a11y.ts` を `use-modal-dialog.ts`（`useModalDialog` / `attachModalDialog`）に作り替える。ref コールバックで `showModal()` し、`close` イベント（Escape 含む）と背景クリック（`e.target === dialog` かつ矩形の外）で `onClose` を呼ぶ。外すときは `close()` と開く前の要素へのフォーカス復帰。5つのモーダルは外側のオーバーレイ div を消し、`<dialog>` 1枚＋`backdrop:` クラスにする。

**対象ブラウザ:** Next.js 16 の既定（`chrome 111 / edge 111 / firefox 111 / safari 16.4`、`node_modules/next/dist/esm/shared/lib/modern-browserslist-target.js`）。これより新しい機能は使わない。

**関連:** [ADR-0013](../adr/0013-modal-as-native-dialog.md)（モーダルは `<dialog>` で作る）、[ADR-0012](../adr/0012-replace-eslint-with-oxlint-and-adopt-typescript-7.md)（oxlint の抑止コメントの書き方）

## Global Constraints

- パッケージ操作は pnpm のみ。push 前に `pnpm exec tsc --noEmit`・`pnpm test`・`pnpm lint`
- dev / preview サーバーは本人が起動する（画面確認は本人に起動してもらってから行う）
- 挙動を変えないリファクタ。文言は触らない
- PR タイトルは `<種類>(<範囲>): <日本語の要約>`（告知なし・ADR-0011）
- ブランチ: `refactor/web-standards`（origin/main から作成済み）
- 抑止コメントは `eslint-disable-next-line <ルール名> -- 理由` 形式

## 置き換える／見送る

| 置き換える | 置き換え先 | Baseline |
|---|---|---|
| 自前フォーカストラップ・Escape・オーバーレイ div・z-[60]/z-[70] | `<dialog>` + `showModal()`（inert・top layer・`::backdrop`） | 2022 |
| `h-screen` / `100vh` / `max-h-[..vh]` | `dvh` | 2022 |
| `-ms-overflow-style`（IE / 旧 Edge） | 削除 | — |
| `[...list].sort()` | `toSorted()` | 2023 |
| `.replace(/<固定文字>/g, …)` | `replaceAll()` | 2020 |

見送り（対象ブラウザで使えない／UX が変わる）: `closedby="any"`（Safari 未対応）、`scrollbar-width` だけにする（Safari 18.2〜）、LocateButton の `interpolate-size`（Chrome のみ）、FilterBar インジケータの anchor positioning（Safari 26〜）、Onboarding の独自スクロールバー（iOS でスクロールに気づかせる意図的な UI）、フィルタのアコーディオンを `<details>` に（制御状態を持っているため）。

## ファイル計画

### Phase 0: 文書

| 操作 | ファイル | 責務 |
|---|---|---|
| Create | `docs/plans/2026-12-11-web-standards-refactor.md` | この計画 |
| Create | `docs/adr/0013-modal-as-native-dialog.md` | モーダルを `<dialog>` + `showModal()` で作る判断。closedby を使わず背景クリックを自前で判定する理由、z-index でなく top layer で重ねる点 |

**コミット分割:** 1. `docs(plan): web-standards-refactor の実装計画` 2. `docs(adr): モーダルを <dialog> で作る（ADR-0013）`

### Phase 1: モーダルを `<dialog>` に

| 操作 | ファイル | 責務 |
|---|---|---|
| Create | `src/hooks/use-modal-dialog.ts` | `attachModalDialog(dialog, onClose)`: 開く前のフォーカスを覚えて `showModal()`。`close` イベントで `dialog.open` が偽なら `onClose`（StrictMode の付け直しで遅れて届く close を無視する）。背景クリック判定。外すときにリスナー解除・`close()`・フォーカス復帰。`useModalDialog` は現行と同じ useCallback + useEffectEvent の ref コールバック |
| Delete | `src/hooks/use-modal-a11y.ts` | 上に置き換え |
| Modify | `src/components/StoreDetailModal.tsx` | オーバーレイ div と抑止コメントを消し `<dialog>`。モバイルは `mt-auto w-full`（下寄せシート）、md は `md:m-auto md:max-w-lg`。`max-h-[90vh]`→`90dvh` |
| Modify | `src/components/FeedbackForm.tsx` | 同上。中央配置 `m-auto w-[calc(100%-2rem)] max-w-sm`。`relative` は外す（fixed を上書きするため） |
| Modify | `src/components/StoreInfoForm.tsx` | 同上。下寄せシート / md で中央 |
| Modify | `src/components/Onboarding.tsx` | `OnboardingModal` を `<dialog>` に。`flex` は `open:flex`（閉じた瞬間に表示が残らないように）。`max-h-[85vh]`→`85dvh` |
| Modify | `src/components/AddressFilterModal.tsx` | 別立てのオーバーレイ div と Fragment を消し `<dialog>` 1枚に。`open:flex flex-col` |
| Modify | `src/app/globals.css` | `@layer base` で `dialog { color: inherit; max-width: none; max-height: none; }`（UA の文字色・最大寸法を打ち消し、各モーダルのクラスで決める） |
| Test | `src/__tests__/use-modal-dialog.test.ts`（旧 `use-modal-a11y.test.ts` を置き換え） | フェイクの dialog で: showModal が呼ばれる／Escape 等で閉じたら onClose／open 中に届いた close は無視／背景クリックで onClose・中身のクリックでは呼ばない／外すとフォーカスが戻る |
| Test | `store-detail-modal` `feedback-form` `store-info-form` `onboarding-modal` `store-filter-modal` の各 `.test.tsx` | `role="dialog"` の div を探す正規表現を `<dialog …>` に。`aria-labelledby` / `aria-label` の確認は残し、`aria-modal` の確認は外す（showModal で暗黙に付く） |

**コミット分割:** 3. `refactor(modal): モーダルを <dialog> と showModal に置き換える`

### Phase 2: CSS・単位

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `src/app/area/layout.tsx` `src/app/about/layout.tsx` `src/app/not-found.tsx` | `h-screen`→`h-dvh` |
| Modify | `src/app/global-error.tsx` | `minHeight: '100vh'`→`'100dvh'` |
| Modify | `src/components/PairScheduleContent.tsx` | `max-h-[50vh]`→`max-h-[50dvh]` |
| Modify | `src/app/globals.css` | `-ms-overflow-style` を削除、コメントを現状に合わせる。`html, body` の margin/padding/width は Tailwind preflight と重複するので削る |

**コミット分割:** 4. `refactor(style): vh を dvh にし、使われないベンダー指定を消す`

### Phase 3: JS

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `src/app/about/page.tsx` `src/lib/area.ts` | `[...x].sort(…)`→`x.toSorted(…)` |
| Modify | `src/lib/report.ts` `src/lib/text-normalize.ts` | 固定文字の `replace(/…/g)`→`replaceAll`（`|`、全角スペース）。正規表現が要るものは残す |
| Verify | `src/__tests__/area.test.ts` `text-normalize.test.ts` `report-route.test.ts` ほか | 既存テストがそのまま通ること |

**コミット分割:** 5. `refactor(lib): toSorted と replaceAll に置き換える`

## 実行順と確認

- 各 Phase 末: `pnpm exec tsc --noEmit && pnpm test && pnpm lint`
- Phase 1 の後、本人に dev サーバーを起動してもらい、ブラウザペインで確認:
  - 店舗詳細（モバイル幅＝下シート / PC 幅＝中央）、詳細から「情報提供」を開いて上に重なる、Escape で上だけ閉じる、背景クリックで閉じる、閉じた後にフォーカスが開いたボタンへ戻る
  - 初回表示の操作案内（自動オープン）を Escape で閉じられる、案内から要望フォームを開いて重なる
  - 絞り込みシート（下寄せ・中身のスクロール・適用）
  - /about・/area の高さとスクロール
- PR タイトル: `refactor(ui): モーダルを <dialog> にするなど Web 標準の機能へ置き換える`
- マージ後: 本番でモバイル Safari の店舗詳細シートと操作案内を確認

## 未決事項

- iOS Safari で `showModal()` 直後に先頭の入力欄へフォーカスが当たりキーボードが出るモーダルがないか（現行も先頭要素へフォーカスするので同じ想定。出る場合は閉じるボタンを先頭に置く順序を確認）
