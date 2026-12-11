# oxlint＋TypeScript 7 移行 実装計画

## 実装後の変更

- **ファイル計画と順序は計画どおり。** 未決事項の 1 つ目は決着した。パネル内の `useState(() => new Date())` で `react/purity` は出なくなり、本人案（呼び出し側で state を作る）への切り替えは不要だった
- **確認の結果。** `pnpm lint` は error 0・warning 10（見込みどおり）、所要は約 0.1 秒。`pnpm exec tsc --noEmit` は TS 7.0.2 でエラー 0（約 0.5 秒）。`pnpm build` も通り、型チェックの段は 410ms、`/` は静的（○）のまま、`tsconfig.json`・`next-env.d.ts` は書き換わらなかった。ブラウザでの確認はまだ（本人に依頼）
- **`pnpm test` は `.claude/worktrees/` 配下の別作業ツリーのテストまで拾う。** そのため素のままでは 273 件失敗する（今回の変更とは無関係で、すべて別作業ツリー側の失敗）。計画にはなかったが、`vitest.config.ts` の `test.exclude` に `.claude/**` を足した（vitest の既定の除外は残す）。素の `pnpm test` で本体の 72 ファイル・823 件だけが走り、すべて通る
- **行単位の抑止が oxlint では届かないことがある。** PR 中に main へ入った #586 の `use-modal-a11y.ts` で、`react-hooks/preserve-manual-memoization` の `eslint-disable-next-line` が効かず error になった。ESLint は `useCallback` の行で報告するが、oxlint は依存配列の行で報告するため。`eslint-disable` / `eslint-enable` の範囲指定に変えて解消した。React Compiler 系のルールを抑止するときは、範囲指定を使うと安全
- **ADR の番号と PR の出し方。** 作業中に #581 がマージされ、ADR-0011 は PR タイトルの規則に使われた。そのため、この判断は ADR-0012 に振り直した。PR タイトルも `N.N.N` ではなく、ADR-0011 の `<種類>(<範囲>): <要約>` にした。PR はこのセッションで出した。コミットは PR 前に 4 件へまとめた（ADR・計画・steering の docs／pair-schedule の refactor／oxlint と vitest の除外／TS 7）

> **位置づけ:** 実装前の計画。どのファイルを、どの順で、どのコミットで触るかを先に決めておく。なぜ ESLint をやめて TS 7 と同時に移るのかは ADR-0012 に書いてあるので、ここでは繰り返さない。

**Goal:** `pnpm lint` を oxlint に、`pnpm exec tsc --noEmit` を TypeScript 7（Go 版 tsc）に置き換える。lint で指摘する範囲と水準は今と同じにする。

**Architecture:** lint 設定は `@oxlint/migrate` で今の `eslint.config.mjs` から `.oxlintrc.json` を作り、oxlint が受け付けないオプションだけ手で外す。既存の `eslint-disable` コメントは oxlint がそのまま読むので書き換えない。ESLint とずれる 2 件はコードと抑止コメントで解消し、警告が 1 件増える exhaustive-deps は既存の警告として残す。TS 7 は `tsc` というコマンド名が変わらないので、CI と自動反映ワークフローは触らない。oxlint を先に入れて typescript-eslint を外してから TS 7 に上げる。こうすると、どのコミットでも `tsc`・`test`・`lint` が通る。

**関連:** [ADR-0012](../adr/0012-replace-eslint-with-oxlint-and-adopt-typescript-7.md)

## Global Constraints

- パッケージ操作は pnpm だけ。push 前に `pnpm exec tsc --noEmit`・`pnpm test`・`pnpm lint` を通す
- dev / preview サーバーは起動しない。`pnpm build` は回してよい。ブラウザでの確認は本人に頼む
- 画面の見た目と文言は変えない
- lint の対象は今と同じ `src` だけ。warning では失敗させない（ESLint と同じ扱い）
- このセッションでは push と PR 作成をしない。PR を出すときのタイトルはパッチの `N.N.N`（番号は PR 作成時に main の最新を見て決める）
- コミットの末尾は `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## ファイル計画

### フェーズ1: 描画中の `new Date()` をなくす

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `src/components/PairSchedulePanel.tsx` | パネルの中で `const [mountedAt] = useState(() => new Date())` を持ち、`useMemo` では `now ?? mountedAt` を使う（依存は `[now, mountedAt]`）。描画中の `new Date()` をなくし、`react/purity` の error を解消する。本人の案は「呼び出す側の state で作って渡す」だが、パネルの中に置く形にする。こうすると、ラスサバに切り替えてパネルが出るたびに日付を取り直す今の挙動が変わらず、`MapPage.tsx` と管理プレビュー（`OverridesAdmin.tsx` は今どおり `now` を渡す）にも手を入れずに済む |
| Verify | `src/__tests__/pair-schedule.test.ts` | 対象は `buildPairScheduleView` の純粋関数だけで、パネルは触らない。`pnpm test` が通ることだけ見る |

**コミット分割**
1. `refactor(pair-schedule): 現在時刻を描画の外で決める`

### フェーズ2: ESLint を oxlint に置き換える

| 操作 | ファイル | 責務 |
|---|---|---|
| Create | `.oxlintrc.json` | `pnpm dlx @oxlint/migrate` で生成する。プラグインは `react` `nextjs` `import` `jsx-a11y`、`categories.correctness` は off で、今の ESLint と同じルール集合にする。jsx-a11y 推奨ルールは今と同じく warn。`control-has-associated-label` の `includeRoles` は oxlint が受け付けないので外す（ほかのオプションは残す）。`$schema` は `./node_modules/oxlint/configuration_schema.json` |
| Delete | `eslint.config.mjs` | 役目を `.oxlintrc.json` に移す。中にあった「jsx-a11y 推奨は warn に落とす」の説明は、`.oxlintrc.json` が JSON でコメントを書けないので、コミットメッセージと ADR に任せる |
| Modify | `package.json` | `scripts.lint` を `oxlint src` にする。devDependencies から `eslint`・`eslint-config-next`・`eslint-plugin-jsx-a11y` を外し、`oxlint`（`^1.97.0`）を足す |
| Modify | `pnpm-lock.yaml` | `pnpm remove` / `pnpm add -D` で更新する |
| Modify | `src/components/Onboarding.tsx` | 252 行目の `<a href="/about">` の直前に `{/* eslint-disable-next-line @next/next/no-html-link-for-pages -- ... */}` を足す。理由は「/about は静的生成の別ページで、モーダルからは素の <a> で通常の遷移にする」。ESLint 版はこの行を指摘していなかったので、oxlint に移すこのコミットで足す。書き方はほかの素の `<a>` とそろえる |
| Verify | `src/**` の `eslint-disable` コメント | `@next/next/…` `react-hooks/…` `jsx-a11y/…` の行・ブロック単位の抑止（`eslint-enable` を含む）を oxlint が読むことは確認済み。書き換えない |

**コミット分割**
2. `chore(lint): ESLint を oxlint に置き換える`

### フェーズ3: TypeScript 7 に上げる

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `scripts/override-tweet-draft.mjs` | 113 行目の JSDoc「```で囲んだ親ポストブロック…」の ``` を言葉に置き換える（例「コードブロックで囲んだ」）。TS 7 はここをコードの始まりと読み、その後の `@param` を落とすため。TS 6 では出ず TS 7 では出ることを、最小の再現ファイルで確認済み |
| Verify | `scripts/scrape.ts` | 82 行目の JSDoc にも ```html があるが、.ts なので型は注釈から取られ、TS 7 でもエラーは出ない（確認済み）。触らない |
| Modify | `package.json` | `typescript` を `^7.0.2` にする |
| Modify | `pnpm-lock.yaml` | `pnpm add -D typescript@^7` で更新する |
| Verify | `tsconfig.json` | 変えない。`plugins: [{ name: "next" }]` はエディタ向けで、TS 7 では読まれないだけ。`pnpm build` の後に Next.js が tsconfig や `next-env.d.ts` を書き換えていないかを `git diff` で見る |
| Verify | `.github/workflows/ci.yml`・`.github/workflows/reflect-user-reports.yml` | どちらも `pnpm exec tsc --noEmit` のまま動く（`typescript@7` の bin 名も `tsc`）。許可リストの `Bash(pnpm exec tsc:*)` も変えなくてよい |

**コミット分割**
3. `chore(deps): TypeScript 7 に上げる`

### フェーズ4: 文書を合わせる

| 操作 | ファイル | 責務 |
|---|---|---|
| Modify | `.kiro/steering/tech.md` | `/kiro:steering` で更新する。「ESLint + Prettier」を「oxlint（Next.js・React Compiler・jsx-a11y のルール）」に、言語の行に TypeScript 7 を書く |
| Modify | `docs/adr/0012-replace-eslint-with-oxlint-and-adopt-typescript-7.md` | フェーズ3 までの確認が通ったら、ステータスを `Accepted` にする |
| Modify | `docs/adr/README.md` | 一覧のステータスを `Accepted` にする |
| Modify | この計画文書 | 計画と違う結果になった点があれば、先頭に「実装後の変更」を足す |

**コミット分割**
4. `docs: ADR-0012 を Accepted にし、steering を oxlint・TypeScript 7 に合わせる`

## 実行順と確認

1. フェーズ1 の後: `pnpm exec tsc --noEmit`・`pnpm test`・`pnpm lint`（ESLint のまま、今と同じ 9 件の warning で通ること）
2. フェーズ2 の後: `pnpm lint` が error 0 で通ること。warning は 10 件の見込み（ESLint の 9 件と同じもの＋`use-store-clusterer.ts` の exhaustive-deps が 1 件増える）。`pnpm exec tsc --noEmit`・`pnpm test`
3. フェーズ3 の後: `pnpm exec tsc --version` が 7.0.x、`pnpm exec tsc --noEmit` がエラー 0。`pnpm test`・`pnpm lint`。`pnpm build` が通ること、型チェックの段で TS 7 の `tsc` が呼ばれていること、`/` が静的（○）のままであること、`git diff` で `tsconfig.json`・`next-env.d.ts` が書き換わっていないこと
4. フェーズ4 の後: 文書の差分だけであることを `git diff --stat` で見る
5. 地図でラスサバに切り替えたときのペア戦／ソロ戦チップと、使い方モーダルの「このサイトについて詳しく見る →」の確認は本人に頼む（見た目と挙動は変わらない想定）
6. PR タイトルは `N.N.N`（パッチ）。マージ後、main の CI（型チェック・テスト）が TS 7 で通ることを確かめる

## 未決事項

- `useState(() => new Date())` に変えても、oxlint の `react/purity` が指摘し続ける場合の扱い。そのときは本人の案（呼び出す側の `MapPage.tsx` で state を作って `now` に渡す）に切り替え、それでも出るなら、理由付きの抑止コメントに落とすかを本人に聞く
- エディタ（VS Code）で TS 7 の型表示を使う設定。リポジトリには `.vscode/` がないので、本人の手元で確認してもらう。計画の範囲外
- Dependabot の週次まとめ PR で `oxlint` と `typescript` が上がったときに、差分が出ないか。最初の 1 回は lint の件数を見てからマージする
