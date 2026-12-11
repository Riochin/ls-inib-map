# useEffect の整理 実装計画

> **位置づけ:** 見た目と動きを変えずに消せる useEffect を、小さい PR に分けて片付けるための計画。見た目や設計が変わる整理（`<dialog>` 化・クラスタの描き方・FilterBar の CSS 化）は対象外で、やるならそれぞれ ADR から始める。テストの細かい手順は実装中に詰める。

**Goal:** 見た目と動きを変えずに、useEffect（`useIsomorphicLayoutEffect` を含む）を 26 か所から 13 か所へ減らす。

**Architecture:** 置き換え先は次の5種類だけにする。
1. ユーザー操作のあとにだけマウントされる部品は、localStorage を `useState(() => …)` の遅延初期化で読む（SSR されないので、ハイドレーションのずれは起きない）。
2. 表示直後のフォーカスは `autoFocus`。
3. 管理画面の初期データは、サーバーコンポーネント（`page.tsx`）で読んで props で渡す。
4. 「最新のコールバックを ref に入れ直すだけ」の useEffect は、React 19.2 で安定版になった `useEffectEvent` に置き換える（リポジトリは React 19.3.1、`eslint-plugin-react-hooks` 7.1.1 で対応済み）。
5. DOM 要素に紐づく購読は、React 19 の「cleanup を返す ref コールバック」か、JSX のイベント（`onScroll`、`setPointerCapture`＋`onPointerMove`）に置き換える。

アンマウント時のタイマー解除だけの useEffect は消す（React 18 以降、アンマウント後の setState は何も起きない）。

**関連:** ADR-0010（URL 化。#579 で `?store=` の書き戻しを useEffect なしで実装済み）、PR #544（ver2.6。StoreInfoForm・StoreDetailPanel を書き換えるため、その2ファイルは後回し）

## Global Constraints

- パッケージ操作は pnpm のみ。dev / preview サーバーは起動しない（ブラウザでの確認は本人に依頼する）
- push 前に `pnpm exec tsc --noEmit`・`pnpm test`・`pnpm lint` を通す。lint の警告は既存の9件から増やさない（`autoFocus` の `jsx-a11y/no-autofocus` は、理由つきで行単位に抑止して相殺する）
- 見た目と動きは変えない。画面の文言・計測イベント（GA4）・URL は触らない
- PR タイトルは PR-0 で決める新しい規則に従う。告知なしの PR は `<種類>(<範囲>): <日本語の要約>`（コミットメッセージと同じ形）にし、`N.N.N` は使わない。各 PR のタイトルは下の表のとおり
- 1 PR のコミットは 1〜2 件。PR-1〜PR-5 は PR-0 のブランチから切るので、PR-0 がマージされるまでは PR-0 のコミットも差分に乗る

## ファイル計画

### PR-0: 計画と PR タイトルの規則（このセッションで出す）

パッチの PR を `2.5.14` のような番号で出すと、PR の一覧を見ても何を直したのか分からない。パッチ番号はアプリのどこにも使われていない（アプリが表示するのは `src/data/releases.ts` の機能リリース番号だけ。告知ワークフローはタイトルが `ver` で始まるかどうかしか見ていない）。そこで、告知なしの PR は中身が分かる名前にする。理由は ADR-0011 に書く。

| 操作 | ファイル | 責務 |
|---|---|---|
| Create | `docs/plans/2026-12-11-useeffect-cleanup.md` | この計画 |
| Create | `docs/adr/0011-descriptive-patch-pr-titles.md` | 告知なしの PR タイトルを `<種類>(<範囲>): <日本語の要約>` にする判断。`verN.N`（告知あり）は今までどおり。`N.N.N` は新しく使わない。種類は `feat` `fix` `refactor` `perf` `docs` `test` `ci` `chore` `style` `revert`。自動の PR（`chore: 設置店舗データの自動更新` など）はすでにこの形 |
| Modify | `docs/adr/README.md` | ADR-0011 を一覧に足す |
| Modify | `.github/workflows/pr-title-lint.yml` | 合格条件を「`^ver[0-9]+\.[0-9]+$`」または「`^(feat\|fix\|refactor\|perf\|docs\|test\|ci\|chore\|style\|revert)(\([a-z0-9-]+\))?: .+`」に変える。`N.N.N` は不合格にする。種類から始まるタイトルは `ver` で始まらないので、`release-announcement.yml` の告知が誤って出ることはない。冒頭コメントとエラーメッセージも書き換える |
| Modify | `CLAUDE.md` | PR タイトルの行を新しい規則に書き換える |

コミット分割:
1. `docs(plan): useeffect-cleanup の実装計画`
2. `ci(pr-title): 告知なしの PR タイトルを中身の分かる名前にする`（ADR-0011・lint・CLAUDE.md）

PR タイトル: `ci(pr-title): 告知なしの PR タイトルを中身の分かる名前にする`

### PR-1: フォームと検索の初期値（−2）

PR タイトル: `refactor(form): 検索欄のフォーカスと送信の待ち時間を useEffect なしで初期化する`

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `src/components/SearchBar.tsx` | 表示時のフォーカスを useEffect から `<input autoFocus>` に置き換える。`inputRef` はフォーカスにしか使っていない（確認済み）ので、`useRef` の import ごと消す。`jsx-a11y/no-autofocus` は「検索ボタンを押して開いた入力欄なので、フォーカスを移すのが期待どおり」という理由つきで行単位に抑止する |
| Modify | `src/components/FeedbackForm.tsx` | 送信の待ち時間 `cooldownMin` を `useState(() => …)` で初期化し、useEffect と `set-state-in-effect` の抑止コメントを消す。この部品は Onboarding と AboutFeedbackButton からボタン押下後にだけマウントされる（`feedbackOpen && …` / `open && …`）ので SSR されない。コメントもその前提に書き換える |
| Test | `src/__tests__/search-bar.test.tsx` | 表示直後に入力欄にフォーカスがあることを確かめる（無ければ足す） |
| Test | `src/__tests__/feedback-form.test.tsx` | localStorage に上限件数の送信記録があると、最初の描画から待ち時間の表示になり送信できないことを確かめる |

コミット: `refactor(form): 検索欄のフォーカスと送信の待ち時間を useEffect なしで初期化する`

### PR-2: 管理画面の初期データをサーバーで読む（−1）

PR タイトル: `refactor(admin): 上書きデータをページ表示時にサーバーで読み込む`

| 操作 | ファイル | 責務 |
|---|---|---|
| Create | `src/lib/overrides-file.ts` | `src/app/api/overrides/route.ts` の `readOverrides()` と `OVERRIDES_PATH` を移す。Node の `fs` を使うサーバー専用モジュール |
| Modify | `src/app/api/overrides/route.ts` | `readOverrides` を新しいモジュールから import する。GET / POST の挙動は変えない。GET は管理画面の再読み込み（`OverridesAdmin.tsx` 200行目付近）でも使っているので残す（確認済み） |
| Modify | `src/app/admin/overrides/page.tsx` | `async` にし、本番の `notFound()` のあとで `readOverrides()` を呼んで `<OverridesAdmin initialFile={…} />` に渡す |
| Modify | `src/app/admin/overrides/OverridesAdmin.tsx` | `initialFile` を props で受けて `useState(initialFile)` の初期値にし、初回の `fetch('/api/overrides')` の useEffect を消す。保存・再読み込みの処理はそのまま |

コミット: `refactor(admin): 上書きデータをページ表示時にサーバーで読み込む`

### PR-3: モーダルのフォーカス管理（−2）

PR タイトル: `refactor(a11y): モーダルのフォーカス管理を ref コールバックと useEffectEvent に置き換える`

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `src/hooks/use-modal-a11y.ts` | `onCloseRef` と、それを入れ直す useEffect を `useEffectEvent(onClose)` に置き換える。フォーカスの閉じ込め・Esc・閉じたときのフォーカス復帰は、`useCallback` で作る ref コールバック（cleanup を返す）に移す。戻り値は `RefObject` から `RefCallback<T>` に変わるが、呼び出し側5か所（AddressFilterModal・FeedbackForm・Onboarding・StoreDetailModal・StoreInfoForm）はどれも `ref={dialogRef}` で渡すだけなので書き換え不要（`.current` を読んでいないことを grep で確かめる） |
| Test | `src/__tests__/` の該当テスト | モーダルを開くと最初の操作できる要素にフォーカスが入る、Tab と Shift+Tab がモーダル内で循環する、Esc で `onClose` が呼ばれる、閉じると開く前の要素にフォーカスが戻る、の4点。無ければ `use-modal-a11y.test.tsx` を足す |

コミット: `refactor(a11y): モーダルのフォーカス管理を ref コールバックと useEffectEvent に置き換える`

### PR-4: 案内モーダルの独自スクロールバー（−2）

PR タイトル: `refactor(onboarding): 独自スクロールバーの監視を ref コールバックとポインタイベントに置き換える`

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `src/components/Onboarding.tsx`（`ScrollArea`） | スクロールへの追従は、スクロール要素の `onScroll={update}` にする。端末のリサイズと中身の高さ変化（`ResizeObserver`）は、スクロール要素の ref コールバックで監視し、cleanup で `disconnect` する（中身の要素は `firstElementChild` で取るか、中身側の ref コールバックで足す）。つまみのドラッグは、`onPointerDown` で `setPointerCapture` し、つまみの `onPointerMove` / `onPointerUp` / `onPointerCancel` で処理して、window へのリスナー登録の useEffect を消す |
| Test | `src/__tests__/onboarding-modal.test.tsx` | 既存テストが通ること。jsdom に `ResizeObserver` が無い場合は、既存のモックに合わせる |

コミット: `refactor(onboarding): 独自スクロールバーの監視を ref コールバックとポインタイベントに置き換える`

### PR-5: 地図ページ（−3）

PR タイトル: `refactor(map): 状態の復元とマーカーのクリック処理から useEffect を減らす`

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `src/components/MapPage.tsx` | URL と localStorage から状態を戻す `useIsomorphicLayoutEffect` 3つ（ゲームタブ・絞り込み条件・開く店）を1つにまとめる。読む順・優先順位（URL → localStorage → 既定値）・`addressIndex` への依存は変えない。この3つは「表示直前に一度だけ、見ている状態を戻す」という同じ役目なので、1か所にあるほうが読みやすい。ただし処理の中身は変わらず、減るのは数だけ |
| Modify | `src/hooks/use-store-clusterer.ts` | `onMarkerClickRef` と、それを入れ直す useEffect を `useEffectEvent(onMarkerClick)` に置き換える。呼ぶのはマーカー追加の useEffect の中で登録するクリックリスナーからなので、`useEffectEvent` の使い方に合う。追加の useEffect の依存配列には入れない（入れるとマーカーを作り直すことになる） |
| Test | `src/__tests__/store-clusterer-diff.test.ts` ほか | 既存テストが通ること |

コミット分割:
1. `refactor(map): 表示前の状態の復元を1つの処理にまとめる`
2. `refactor(map): マーカーのクリック処理を useEffectEvent で受け取る`

### PR-6: #544 のマージ後に回すもの（−3）

#544（ver2.6）が main に入ってから着手する。それまではセッションを立てない。

PR タイトル: `refactor(form): 店舗情報フォームと共有ボタンから useEffect を減らす`

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `src/components/StoreInfoForm.tsx` | FeedbackForm と同じく `cooldownMin` を遅延初期化にし、useEffect と抑止コメントを消す（MapView から `infoFormStore && …` で開いたときだけマウントされる） |
| Modify | `src/components/StoreDetailPanel.tsx` | 「コピーしました」表示のタイマーを解除するだけの useEffect を消す |
| Modify | `src/components/MapView.tsx` | 吹き出しの中の同じタイマー解除の useEffect を消す |
| Test | `src/__tests__/store-info-form.test.tsx` | 送信記録が上限のとき、最初の描画から送信できないことを確かめる |

コミット分割:
1. `refactor(form): 店舗情報フォームの待ち時間を useEffect なしで初期化する`
2. `refactor(map): 共有ボタンのタイマー解除だけの useEffect を消す`

### 残す 13 か所と理由

| 場所 | 理由 |
|---|---|
| `use-store-clusterer.ts` のクラスタラ作成・マーカー増減（2） | MarkerClusterer という外部の仕組みとの同期。消すにはクラスタの描き方を変える必要があり、ADR が要る |
| `FilterBar.tsx`（2） | 下線の位置の計測と切り替えアニメーション。CSS に置き換えると見た目が変わる（ボタン幅を揃えるなど） |
| `MapView.tsx` の現在地への移動・`focusStore` の消費（2） | 位置情報や店の指定が地図の準備より先に来る場合を、地図が使えるようになった時点で処理している。ハンドラに移すには、地図の操作をページ側に出す作り直しが要る |
| `MapPage.tsx` の状態の復元（PR-5 でまとめた1） | 静的生成と一致させてから描画前に差し替えるための処理（ADR-0010） |
| `Onboarding.tsx` の初回訪問の判定（1） | 同上。`useSyncExternalStore` にしても中身は同じ |
| `use-pwa-launch-tracking.ts`・`use-keyboard-navigation-tracking.ts`（2） | `instrumentation-client.ts` へ移すと、地図ページ以外でも計測されて数字の意味が変わる。GA の読み込み前に動くので、PWA 起動を取りこぼす恐れもある |
| `ApproximateCircle.tsx`・`global-error.tsx`・`use-geolocation.ts`（3） | 外部の仕組み（Google Maps の円・Sentry・位置情報の許可状態）との同期で、useEffect が正しい使い方 |

## 実行順と確認

1. PR-0 をこのセッションで作る。main から切ったブランチ `ci/descriptive-pr-titles` に計画・ADR-0011・lint・CLAUDE.md をコミットし、push して PR を出す
2. PR-1〜PR-5 は触るファイルが重ならないので、それぞれ別セッション・別ブランチで並行して進める。どれも `ci/descriptive-pr-titles` から切る（新しいタイトルの規則の lint がそのまま効く）。PR-0 を先にマージしてもらう
3. 各 PR の前に回すもの:

   ```bash
   pnpm exec tsc --noEmit
   pnpm test
   pnpm lint
   ```

4. useEffect の数を数え、その PR の分だけ減ったことを確かめる（計画時点の main は 26）:

   ```bash
   grep -rnP "\buse(Effect|LayoutEffect|IsomorphicLayoutEffect)\(" src --include='*.ts' --include='*.tsx' | grep -vE "__tests__|\.test\.|use-isomorphic-layout-effect.ts" | wc -l
   ```

5. ブラウザでの確認（本人に依頼）。PR 本文に確認手順として書く:
   - PR-1: 検索ボタンを押すと入力欄にカーソルが入る。送信を上限まで行ったあとにフォームを開くと、最初から待ち時間が出る
   - PR-2: `/admin/overrides` を開くと一覧がすぐ出て、保存すると反映される
   - PR-3: 各モーダルで、開いたときのフォーカス、Tab の循環、Esc で閉じる、閉じたあとのフォーカスの戻り
   - PR-4: 案内モーダルのスクロールバーが、スクロール・画面の回転・ページ切り替え・つまみのドラッグ（つまみの外に指を出しても続く）に追従する
   - PR-5: `?game=` `?store=` と絞り込みの共有リンクで開いたときに、ちらつかずに復元される。ピンを押すと店が開く
6. PR-6 は #544 のマージ後に、別セッションで同じ手順で進める

## 未決事項

- なし（`inputRef` の用途と `/api/overrides` の GET の利用箇所は調査中に確認済み）
