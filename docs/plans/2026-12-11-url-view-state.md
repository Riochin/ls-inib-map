# 見ている状態の URL 共有 実装計画

## 実装後の変更

- **`?store=` の書き戻しは useEffect ではなく、店を開く・閉じるハンドラの中で書く。** 計画では開閉の state を見る useEffect で書き、共有リンクの初回の null で消さないよう ref で初回を飛ばしていた。useEffect を増やさない方針に合わせ、`MapView.tsx` の各ハンドラ（ピン・吹き出しを閉じる・地図クリック・詳細を開く／閉じる・`focusStore` の消費）から `writeStoreUrl` を呼ぶ形にした。開閉の操作があるまで誰も書かないので、初回を飛ばす ref は要らなくなった
- **PR はパッチ（`2.5.14`）で出した。** 計画では機能リリースの `verN.N` にする予定だったが、告知チェックリストを出さないパッチ扱いに変えた（Riochin/ls-inib-map#579）

> **位置づけ:** 実装前の計画。どのファイルを、どの順で、どのコミットで触るかを先に決めておく。なぜ「何を見ているか」の3つだけを URL に載せるのか、なぜ `useSearchParams` を使わないのかは ADR-0010 に書いてあるので、ここでは繰り返さない。

**Goal:** 地図ページで選んだゲームタブ・絞り込み条件・開いている店舗を URL クエリに反映し、アドレスバーをコピーするだけで同じ画面を共有できるようにする。

**Architecture:** 既存の `?game=`（`parseFilterFromSearch` / `buildFilterQueryUrl`）と同じ形で、`src/lib/filter-storage.ts` に絞り込み条件（`StoreFilter`）と店舗 ID の URL 変換関数を足す。どちらも「検索文字列 → 値」「現在の URL＋値 → 新しい URL」の純粋関数にして vitest で確かめる。画面側は `useIsomorphicLayoutEffect` で `window.location.search` を読み、変更時に `history.replaceState` で書く。

**関連:** [ADR-0010](../adr/0010-view-state-in-url-query.md)

## Global Constraints

- トップ `/` の静的生成を崩さない。`useSearchParams` とサーバー側の `searchParams` は使わない（`pnpm build` で `/` が静的（○）のままであることを確かめる）
- URL への書き込みは `history.replaceState` だけ。`pushState` は使わない
- 自分の扱わないクエリ（`utm_*` など）は消さない。既定値は URL に載せない
- 優先順位は URL → localStorage → 既定値。不正値は項目単位で捨てる
- 画面の文言は増やさない（見た目は変わらない）
- パッケージ操作は pnpm だけ。push 前に `pnpm exec tsc --noEmit`・`pnpm test`・`pnpm lint` を通す
- dev / preview サーバーは起動しない。ブラウザでの確認は本人に頼む
- このセッションでは push と PR 作成をしない。PR を出すときのタイトルは機能リリースの `verN.N`（番号は PR 作成時に main の最新を見て決める）
- コミットの末尾は `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## ファイル計画

### フェーズ1: 絞り込み条件を URL に載せる

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `src/lib/filter-storage.ts` | `STORE_FILTER_QUERY_PARAMS`（`region` `pref` `city` `ward` `min` `stream` `rec` `smoke` `open` `info`）を定義する。`parseStoreFilterFromSearch(search, index)`：自分のキーが1つも無ければ null（localStorage へ回す）。あれば項目ごとに検証して `StoreFilter` を返す。地方は `REGIONS`、都道府県は `PREFECTURES`（地方があればその地方の県だけ）、市区は都道府県が1つのときだけ `index.prefectureCities`、区は市区があるときだけ `index.cityWards` に含まれるものを残す。`min` は1以上の整数、スイッチは `1` だけ、`info` は `rich` / `poor` だけ。`buildStoreFilterQueryUrl(currentUrl, filter)`：自分のキーを全部消してから、既定値でない項目だけを決まった順に足す |
| Modify | `src/components/MapPage.tsx` | 絞り込み条件の復元を「URL → localStorage → 既定値」に変える（`parseStoreFilterFromSearch(window.location.search, addressIndex)`）。`handleApplyStoreFilter` で `buildStoreFilterQueryUrl` を `replaceState` に渡す |
| Test | `src/__tests__/filter-storage.test.ts` | シリアライズ→パースの往復（地方のみ・複数県・市区と区・設備と充実度の全部入り）、既定値で自分のキーが URL から消えること、`game` `store` `utm_source` やハッシュが残ること、不正値（知らない地方・地方に属さない県・複数県での市区・存在しない市区／区・`min=abc` `min=0` `min=2.5`・`stream=true`・`info=xyz`）がその項目だけ既定値になること、自分のキーが無いと null になること |

**コミット分割**
3. `feat(map): 絞り込み条件を URL に載せてリンクで共有できるようにする`

### フェーズ2: 開いている店舗を URL に書き戻す

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `src/lib/filter-storage.ts` | `STORE_QUERY_PARAM = 'store'`、`parseStoreIdFromSearch(search)`、`buildStoreQueryUrl(currentUrl, storeId \| null)` を足す（null で外す。他のキーは残す） |
| Modify | `src/components/MapPage.tsx` | 読み込み時の `?store=` の読み取りを `parseStoreIdFromSearch` に置き換える |
| Modify | `src/components/MapView.tsx` | 吹き出し（`openStoreId`）か詳細画面（`detailStore`）のどちらかが開いている間は `?store=<id>` を書き、両方閉じたら外す。詳細画面の店を優先する。店を開く・閉じるハンドラの中で書く（共有リンクで開いた直後、地図の準備ができて店を開くまでに `?store=` を消さないため、描画をきっかけには書かない） |
| Test | `src/__tests__/filter-storage.test.ts` | `?store=` の読み取り、付ける・外す、他のキー（`game`・絞り込み条件）を壊さないこと |

**コミット分割**
4. `feat(map): 開いている店舗を URL に書き戻す`

### 文書

| 操作 | ファイル | 責務 |
|---|---|---|
| Create | `docs/adr/0010-view-state-in-url-query.md` | 判断（何を載せる・載せない、書き方・読み方、却下案） |
| Modify | `docs/adr/README.md` | 一覧に 0010 を足す |
| Create | `docs/plans/2026-12-11-url-view-state.md` | この計画 |

**コミット分割**
1. `docs(adr): 「何を見ているか」だけを URL クエリに載せる ADR-0010`
2. `docs(plan): url-view-state の実装計画`

## 実行順と確認

1. ADR と計画をそれぞれ単独でコミットする
2. フェーズ1 → `pnpm test src/__tests__/filter-storage.test.ts`・`pnpm exec tsc --noEmit`
3. フェーズ2 → 同上
4. 最後に `pnpm exec tsc --noEmit`・`pnpm test`・`pnpm lint` をまとめて通す。`pnpm build` で `/` が静的生成のままであることも確かめる
5. ブラウザでの確認（本人に依頼）:
   - 「東京都・配信台あり」で適用 → URL が `/?pref=東京都&stream=1` になる。その URL を別タブで開くと同じ絞り込みになる
   - 絞り込みを全部外す → URL から該当キーが消える
   - ゲームタブを切り替えても絞り込みのキーが残る（逆も同じ）
   - 店のピンを押す → `?store=<id>` が付く。吹き出しを閉じる → 外れる。詳細を見る → 閉じる、でも同じ
   - `/?store=<id>` を開く → 店が開き、URL の `store` は消えない
   - 「戻る」で絞り込みや店の開閉の履歴をたどらない（前のページに戻る）

## 未決事項

- 存在しない店舗 ID や不正な絞り込み値が URL に残ったとき、読み込み直後に URL から消すかどうか。今は消さない（`?game=` の不正値も消していない）。次に絞り込みを適用したり店を開いたりした時点で書き直される
