import { describe, it, expect } from 'vitest'
import { extractFailure } from '../ci-failure-excerpt.mjs'

const T = '2026-12-11T09:48:07.5904766Z '
const log = (...lines: string[]) => lines.map((line) => T + line).join('\n')
const REPORT = '##[group]Run ./.github/actions/report-failure'

describe('extractFailure', () => {
  it('エラー行を手前の数行と一緒に抜き出し、タイムスタンプと色を外す', () => {
    const lines = Array.from({ length: 20 }, (_, i) => `step ${i}`)
    const out = extractFailure(log(...lines, '\x1b[31m##[error]boom\x1b[0m', 'after'))
    expect(out.split('\n')).toEqual(['step 16', 'step 17', 'step 18', 'step 19', '##[error]boom'])
  })

  it('エラー行が無ければ、失敗通知より前の末尾を返す', () => {
    const out = extractFailure(log('Attempting creation of pull request', REPORT, '新規Issueを作成しました'))
    expect(out).toBe('Attempting creation of pull request')
  })

  it('失敗通知が出した Claude のエラーは残す', () => {
    const out = extractFailure(log('##[error]Action failed', REPORT, 'with:', '##[error]Claude のエラー: limit'))
    expect(out).toContain('##[error]Claude のエラー: limit')
    expect(out).not.toContain('with:')
  })

  it('run: の中身の表示はエラーとみなさない', () => {
    const out = extractFailure(log('\x1b[36;1mfatal "x"\x1b[0m', 'ok'))
    expect(out).toBe('ok')
  })

  it('40行・1行300文字までに収める', () => {
    const lines = Array.from({ length: 100 }, (_, i) => `##[error]${i} ${'x'.repeat(500)}`)
    const out = extractFailure(log(...lines)).split('\n')
    expect(out).toHaveLength(40)
    expect(out.at(-1)).toMatch(/^##\[error\]99 /)
    expect(Math.max(...out.map((line) => line.length))).toBe(300)
  })

  it('コードブロックを閉じる文字列を無害化する', () => {
    expect(extractFailure(log('##[error]``` @someone'))).not.toContain('```')
  })
})
