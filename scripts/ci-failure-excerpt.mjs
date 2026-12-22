// @ts-check
/**
 * diagnose-failure ワークフローの「失敗ログの抜粋」ロジック。
 *
 * Claude に最初に読ませる手がかりであり、Claude が動かなかったときは Issue にそのまま載せる。
 * override-tweet-draft.mjs と同じく依存なしの ESM なので、`pnpm install` なしに node で実行できる。
 *
 * 使い方: node scripts/ci-failure-excerpt.mjs <ジョブのログ> [...]
 */

import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const MAX_LINES = 40
const MAX_LINE_LENGTH = 300
/** エラー行の手前を何行残すか */
const CONTEXT_BEFORE = 4

const TIMESTAMP = /^\uFEFF?\d{4}-\d{2}-\d{2}T[\d:.]+Z ?/
const ANSI = /\x1b\[[0-9;]*m/g
/** Actions が `run:` の中身を表示する行の色。エラー文ではなくスクリプト本文なので除く */
const SCRIPT_ECHO = '\x1b[36;1m'
const REPORT_FAILURE_START = '##[group]Run ./.github/actions/report-failure'
const NOISE = /^(##\[(endgroup|start-action|end-action)|\s*$|(remote: )?(Resolving deltas|Receiving objects|Counting objects|Compressing objects):)/
const ERROR_LINE = /##\[error\]|^\s*(\w*Error|fatal|ERR_\w+|ELIFECYCLE)\b|^\s*FAIL\b/

/**
 * ジョブのログから、原因の手がかりになる行を最大 40 行で抜き出す。
 * エラー行が無ければ、失敗通知より前の末尾を返す。
 * @param {string} log
 * @returns {string}
 */
export function extractFailure(log) {
  const lines = log
    .split(/\r?\n/)
    .filter((line) => !line.includes(SCRIPT_ECHO))
    .map((line) => line.replace(TIMESTAMP, '').replace(ANSI, ''))

  // 失敗通知（report-failure）以降は後始末のログ。ただし通知側が出す Claude のエラーは残す
  const start = lines.findIndex((line) => line.startsWith(REPORT_FAILURE_START))
  const kept = lines
    .filter((line, i) => start === -1 || i < start || line.startsWith('##[error]'))
    .filter((line) => !NOISE.test(line))

  const picked = new Set()
  kept.forEach((line, i) => {
    if (!ERROR_LINE.test(line)) return
    for (let j = Math.max(0, i - CONTEXT_BEFORE); j <= i; j++) picked.add(j)
  })
  const source = picked.size > 0 ? kept.filter((_, i) => picked.has(i)) : kept

  return [...new Set(source)]
    .slice(-MAX_LINES)
    .map((line) => line.slice(0, MAX_LINE_LENGTH).replaceAll('```', "'''"))
    .join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const excerpts = process.argv.slice(2).map((path) => extractFailure(readFileSync(path, 'utf-8')))
  console.log(excerpts.join('\n----\n'))
}
