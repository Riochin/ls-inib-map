# ADR-0012: lint を oxlint に置き換え、TypeScript 7 へ同時に上げる

- 日付: 2026-12-11
- ステータス: Accepted
- 関連: [実装計画](../plans/2026-12-11-oxlint-typescript-7.md)、[Announcing TypeScript 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)、[oxlint Built-in Plugins](https://oxc.rs/docs/guide/usage/linter/plugins)、[oxc: React Compiler Support](https://oxc.rs/blog/2026-08-18-react-compiler-support)、[ADR-0007](0007-dependency-updates-with-dependabot.md)、Next.js 同梱ドキュメント `useTypeScriptCli.md`

## 背景

- TypeScript 7.0（Go で書き直した tsc）が 2026-07-08 に出た。`typescript@7` の `tsc` がそのまま Go 版になる。いまは `typescript` 6.0.3 を使っている。
- 手元で `--noEmit`（インクリメンタルなし）を測ると、tsc 6 は 5.1 秒、TS 7.0.2 は 0.35 秒だった。Rust 移植の tsrs（7.1.0-rc.3）は 0.18 秒で、出すエラーは TS 7 と同じだった。
- TS 7.0 には JS API がない。`pnpm why typescript` で見ると、`typescript` に依存しているのは eslint-config-next 経由の typescript-eslint 系だけだった。typescript-eslint の最新（8.75.0）は `typescript <6.1.0` しか受け付けない。**TS 7 に上げられない理由は ESLint だけ**。
- Next.js 16.4 の `next build` は標準で手元の `tsc` CLI を呼ぶ（`experimental.useTypeScriptCli`）。TS 7 でもビルド時の型チェックは動く。
- `pnpm lint`（ESLint）は約 7.7 秒かかる。lint は CI では走らず、push 前に手元で回している。
- oxlint 1.97.0 に `@oxlint/migrate` で移すと、81 ルールを引き継げた。React Compiler 系（`set-state-in-effect`・`purity` など）・jsx-a11y・Next.js のルールはネイティブ実装があり、既存の `eslint-disable` コメントも `@next/next/…` `react-hooks/…` の名前のまま効いた。実行は約 0.1 秒だった。
- ただし ESLint と結果が完全には一致しない。
  - `PairSchedulePanel.tsx` の `useMemo` 内の `new Date()` を `react/purity` が **error** で指摘する（ESLint は指摘なし）
  - `Onboarding.tsx` の素の `<a href="/about">` を `no-html-link-for-pages` が warning で指摘する（ESLint は指摘なし）
  - `use-store-clusterer.ts` の exhaustive-deps が 3 件から 4 件になる
  - `@next/next/no-location-assign-relative-destination` は oxlint に未実装。jsx-a11y の `control-has-associated-label` の `includeRoles` オプションは未対応で、設定から外す必要がある
- TS 7 では JSDoc の説明文に ` ``` ` があると、後に続く `@param` が読まれなくなる。`scripts/override-tweet-draft.mjs` でこれが原因のエラーが 3 件出る（TS 6 では出ない）。
- Dependabot（ADR-0007）からは、TS 7 への major 更新 PR はまだ届いていない。

## 決定

ESLint を oxlint に置き換え、同時に `typescript` を 7 系に上げる。

- lint は `oxlint` で行う。eslint・eslint-config-next・eslint-plugin-jsx-a11y は外す
- 引き継ぐ水準は今の ESLint 設定と同じにする（Next.js 推奨＋jsx-a11y 推奨は warn）
- 型チェックは `typescript@^7` の `tsc --noEmit` で行う。コマンド名が同じなので、CI と自動反映ワークフローの呼び出しは変えない
- ESLint と結果がずれる箇所（背景の 3 件）は、実装計画で 1 件ずつ扱いを決める

理由:

- TS 7 を止めているのは typescript-eslint だけなので、ESLint をやめればその依存ごと消える
- 2 つを別々に進めると、間に「TS 6 と 7 を両方抱える」期間ができる。一緒に移せばそれがない
- lint は 7.7 秒から 0.1 秒、型チェックは 5.1 秒から 0.35 秒になる。push 前に毎回回すのが苦にならなくなる
- 必要なルール（React Compiler 系・jsx-a11y・Next.js）は oxlint にネイティブ実装があり、JS プラグインに頼らずに済む

## 検討した選択肢

### 案B: TS 7 だけ上げ、typescript-eslint には TS 6 の API を別に渡す

- 概要: `typescript@7` を入れ、pnpm の overrides で typescript-eslint の参照先を `@typescript/typescript6`（TS 6 の API を再公開する互換パッケージ）に向ける
- 利点: lint の結果が今と変わらない
- 欠点 / リスク: TS を 2 つ抱える。overrides は typescript-eslint が TS 7 に対応したら外す必要があり、外し忘れやすい。lint の 7.7 秒は残る
- 却下理由: 一時しのぎの設定を 1 人で保守することになり、得られるのは型チェックの短縮だけ

### 案C: typescript-eslint の TS 7 対応を待ち、ESLint のまま TS 7 に上げる

- 概要: 何もせず待ち、対応後に `typescript` だけ上げる
- 利点: 変更が最小。lint の結果が変わらない
- 欠点 / リスク: 対応の時期が読めない。待っても lint の遅さは変わらない
- 却下理由: いつ来るか分からない対応を待っても、得られるのは型チェックの短縮だけ

### 案D: 型チェックに tsrs を使う

- 概要: TS 6 は残し、CI の型チェックだけ `tsrs --noEmit` に置き換える（コマンド名が違うので `tsc` とぶつからない）
- 利点: 0.18 秒で最も速い
- 欠点 / リスク: まだ RC。TS 7 の Go 版を関数単位で移植しているので、TS 6 のまま入れると「CI は TS 7 相当、エディタとビルドは TS 6」と食い違う
- 却下理由: 0.35 秒との差は小さく、RC を入れる理由にならない。TS 7 に移った後なら、同じ診断のまま差し替えられる

## 影響

- 楽になる: lint と型チェックが合わせて 1 秒未満になる。devDependencies から ESLint 系が 3 つ減り、Dependabot の更新対象も減る。TS 7 以降の更新（7.1 の API 再提供・tsrs）にそのまま乗れる
- 難しくなる: ESLint のプラグインを足す感覚でルールを増やせない（oxlint にないルールは JS プラグイン扱いになり遅くなる）。oxlint のルール実装は ESLint 版と細部がずれることがあり、背景の 3 件のような差分を自分で判断する必要がある。tsconfig の `next` プラグイン（エディタ補助）など、TS の JS API を前提にした仕組みは TS 7.0 では使えない
- 見直しの目安: 型情報を使うルールが欲しくなったら、oxlint の型情報つき lint を検討する。oxlint で足りないルールが増えて JS プラグインに頼る割合が大きくなったら、ESLint（typescript-eslint の TS 7 対応後）へ戻すかを考え直す
