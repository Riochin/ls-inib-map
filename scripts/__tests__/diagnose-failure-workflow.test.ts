import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 失敗の自動調査ワークフロー（ADR-0014）の契約テスト。
 *
 * `workflow_run` は対象をワークフロー名で列挙するしかなく、report-failure を使うワークフローを
 * 足したり改名したりしても黙って調査されなくなる。ここで食い違いを検知する。
 */

const DIR = resolve(__dirname, '../../.github/workflows')
const SELF = 'diagnose-failure.yml'
const read = (file: string) => readFileSync(resolve(DIR, file), 'utf-8')

describe('diagnose-failure ワークフロー', () => {
  it('report-failure を使うワークフローを過不足なく対象にする', () => {
    const using = readdirSync(DIR)
      .filter((file) => file !== SELF)
      .map(read)
      .filter((yml) => /uses:\s*\.\/\.github\/actions\/report-failure/.test(yml))
      .map((yml) => yml.match(/^name:\s*(.+)$/m)?.[1].trim())

    const block = read(SELF).match(/^ {4}workflows:\n((?: {6}- .+\n)+)/m)?.[1] ?? ''
    const targets = block.trim().split('\n').map((line) => line.replace(/^\s*- /, ''))

    expect(targets.toSorted()).toEqual(using.toSorted())
  })

  it('自分自身の失敗では report-failure を呼ばない（ループ防止）', () => {
    expect(read(SELF)).not.toMatch(/uses:\s*\.\/\.github\/actions\/report-failure/)
  })

  it('Claude に許すのはリポジトリ内の読み取りと diagnosis.md の書き込みだけ', () => {
    const yml = read(SELF)
    expect(yml.match(/--allowedTools "(.+)"/)?.[1]).toBe('Read(./**),Glob,Grep,Edit(./diagnosis.md)')
    expect(yml.match(/--disallowedTools "(.+)"/)?.[1]).toContain('Bash')
    expect(yml).not.toMatch(/show_full_output:\s*true/)
  })

  it('Claude が失敗しても結果を投稿する', () => {
    const yml = read(SELF)
    expect(yml).toMatch(/continue-on-error: true/)
    expect(yml).toMatch(/if: always\(\) && steps\.collect\.outputs\.issue != ''/)
  })
})
