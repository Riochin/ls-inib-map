import { describe, it, expect } from 'vitest'
import type { Store } from '@/types/store'
import type { OverrideEntry } from '@/types/overrides'
import { buildReportPrBody, cell, type ReportIssue } from '../report-pr-body'

const store = (id: string, name: string, count: number): Store => ({
  id,
  name,
  address: '東京都',
  lat: 35,
  lng: 139,
  games: ['gundam-exvs'],
  machineCounts: { 'gundam-exvs': count },
})

const report = (number: number, storeId: string, sns = '（未記入）', thanks = '—'): ReportIssue => ({
  number,
  url: `https://example.com/${number}`,
  title: '',
  body: `- store-id: ${storeId}\n- SNS ID: ${sns}\n- お礼リプライ: ${thanks}\n`,
})

function build(
  before: Record<string, OverrideEntry>,
  after: Record<string, OverrideEntry>,
  reports: ReportIssue[],
): string {
  return buildReportPrBody({
    before: { overrides: before },
    after: { overrides: after },
    stores: [store('s1', '店1', 5), store('s2', '店2', 3)],
    scraped: { overrides: {} },
    reports,
    reflected: reports.map((r) => r.number),
  })
}

describe('buildReportPrBody', () => {
  it('確定の台数変更を増減・公式・Issue つきで出し、ツイート必要とする', () => {
    const body = build(
      {},
      {
        s1: {
          source: 'admin',
          note: 'Issue #10',
          machineCounts: { 'gundam-exvs': 4 },
          countBaselines: { 'gundam-exvs': 5 },
        },
      },
      [report(10, 's1', '@\u200babc', '可')],
    )
    expect(body).toContain('| 店1 | イニブ | 5台 | **4台** | −1 | 5台 | ❔ 未確認 → ✅ 確定 | 🐦 要 | #10 |')
    expect(body).toContain('ツイート: 必要（1店）')
    expect(body).toContain('お礼メンション: `@abc`')
    expect(body).toContain('\nCloses #10\n')
  })

  it('台数が同じでも確定に変われば ±0 で出す', () => {
    const body = build(
      {},
      { s1: { source: 'admin', machineCounts: { 'gundam-exvs': 5 }, countBaselines: { 'gundam-exvs': 5 } } },
      [report(10, 's1')],
    )
    expect(body).toContain('| 5台 | **5台** | ±0 |')
  })

  it('未確認だけならツイート不要とし、未登録（—）と「なし」を書き分ける', () => {
    const body = build(
      {},
      { s1: { source: 'user-report', smoking: 'no', hasStreamingByGame: { 'gundam-exvs': 'yes' } } },
      [report(10, 's1')],
    )
    expect(body).toContain('## ツイート: 不要')
    expect(body).toContain('### 店1 #10')
    expect(body).toContain('| 喫煙所 | — | **なし** |')
    expect(body).toContain('| 配信台（イニブ） | — | **あり** |')
    expect(body).toContain('## 台数の変更\n\nなし')
  })

  it('見出しと確度が違う項目に印を付ける', () => {
    const body = build(
      {},
      { s1: { source: 'admin', smoking: 'yes', attributeSources: { smoking: 'user-report' } } },
      [report(10, 's1')],
    )
    expect(body).toContain('| 喫煙所 | — | **あり**（❔ 未確認） |')
  })

  it('変更のない店の Issue は別枠に出し、Closes には残す', () => {
    const entry: OverrideEntry = { source: 'user-report', remarks: '閉店したとの情報があります。' }
    const body = build({ s2: entry }, { s2: entry }, [report(20, 's2')])
    expect(body).toContain('- #20 店2')
    expect(body).toContain('Closes #20')
    expect(body).not.toContain('### 店2')
  })
})

describe('cell', () => {
  it('表の区切り・改行・メンション・Issue 参照を無害化する', () => {
    expect(cell('a|b\n@abc #12 <b>')).toBe('a\\|b<br>@\u200babc #\u200b12 &lt;b>')
  })
})
