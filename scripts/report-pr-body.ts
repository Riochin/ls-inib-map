import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { applyOverrides } from '@/lib/apply-overrides'
import { officialCount } from '@/lib/count-baseline'
import { getGameLabel } from '@/lib/marker-color'
import {
  GAME_TITLES,
  STORE_ATTRIBUTES,
  TERNARY_LABELS,
  readAttribute,
  type AttributeDef,
} from '@/lib/store-attributes'
import type { Provenance, Store, TernaryState } from '@/types/store'
import type { OverridesFile } from '@/types/overrides'
import { collectThanks, deepEqual, detectChanges } from './override-tweet-draft.mjs'

/**
 * ユーザー報告の自動反映 PR（reflect-user-reports.yml）の本文を、overrides.json の編集前後から作る。
 *
 * コードの差分を読まなくても、台数・店舗情報の変更、ツイートの要否、元の Issue が分かるようにする。
 * 値は地図に出るもの（公式＋自動取得＋上書き）どうしで比べる。ツイートの要否は、マージ後に
 * 下書き Issue を作る override-tweet-draft.mjs の判定をそのまま使う。
 *
 *   pnpm exec tsx scripts/report-pr-body.ts --base <編集前> --reports <Issue の JSON> \
 *     --issues <反映した番号の一覧> --out <出力先> [--after <編集後>]
 */

export interface ReportIssue {
  number: number
  url: string
  title: string
  body: string
}

export interface ReportPrBodyInput {
  before: OverridesFile
  after: OverridesFile
  /** 公式データ（stores.json） */
  stores: Store[]
  /** 公式サイトからの自動取得（scrape-attributes.json） */
  scraped: OverridesFile
  reports: ReportIssue[]
  /** 実際に反映できた Issue 番号 */
  reflected: number[]
}

interface Row {
  label: string
  before: string
  after: string
}

const NONE = '—'
const isConfirmed = (source: Provenance | undefined): boolean => source === 'admin'
const confidence = (confirmed: boolean): string => (confirmed ? '✅ 確定' : '❔ 未確認')

/** 自由記述を表のセルに入れる。表の崩れと、メンション・Issue 参照の誤発火を防ぐ。 */
export function cell(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/([@#])(?=\w)/g, '$1\u200b')
    .replace(/\r?\n/g, '<br>')
}

function formatValue(def: AttributeDef, value: unknown): string {
  if (value === undefined || value === null || value === '') return NONE
  if (def.kind === 'ternary') return TERNARY_LABELS[value as TernaryState]
  if (def.kind === 'number') return `${value}台`
  if (Array.isArray(value)) return value.length > 0 ? cell(value.join('、')) : NONE
  return cell(String(value))
}

/** 台数以外の、地図に出る内容の変更を1項目1行にする。 */
function infoRows(before: Store, after: Store, entryConfirmed: boolean): Row[] {
  const rows: Row[] = []
  const add = (label: string, b: string, a: string) => {
    if (b !== a) rows.push({ label, before: b, after: a === NONE ? a : `**${a}**` })
  }

  add('営業状態', before.closed ? '閉店' : '営業中', after.closed ? '閉店' : '営業中')
  add('公式の店舗一覧', before.delisted ? '掲載なし' : '掲載あり', after.delisted ? '掲載なし' : '掲載あり')
  add('店名', cell(before.name), cell(after.name))
  add('住所', cell(before.address), cell(after.address))
  add('ピン位置', `${before.lat}, ${before.lng}`, `${after.lat}, ${after.lng}`)

  for (const def of STORE_ATTRIBUTES as readonly AttributeDef[]) {
    const sourceKey = def.sourceKey as keyof NonNullable<Store['attributeSources']>
    const wasConfirmed = isConfirmed(before.attributeSources?.[sourceKey])
    const nowConfirmed = isConfirmed(after.attributeSources?.[sourceKey])
    const compare = (label: string, b: unknown, a: unknown) => {
      const from = formatValue(def, b)
      const to = formatValue(def, a)
      if (from !== to) {
        // 見出しの確度と違う項目だけ、その場で断る
        const mark = to !== NONE && nowConfirmed !== entryConfirmed ? `（${confidence(nowConfirmed)}）` : ''
        rows.push({ label, before: from, after: to === NONE ? to : `**${to}**${mark}` })
      } else if (to !== NONE && wasConfirmed !== nowConfirmed) {
        rows.push({
          label,
          before: `${from}（${confidence(wasConfirmed)}）`,
          after: `${to}（**${confidence(nowConfirmed)}**）`,
        })
      }
    }
    const b = readAttribute(before, def)
    const a = readAttribute(after, def)
    if (def.scope === 'store') {
      compare(def.label, b, a)
      continue
    }
    for (const game of GAME_TITLES) {
      compare(
        `${def.label}（${getGameLabel(game)}）`,
        (b as Record<string, unknown> | undefined)?.[game],
        (a as Record<string, unknown> | undefined)?.[game],
      )
    }
  }

  add('補足', cell(before.remarks ?? '') || NONE, cell(after.remarks ?? '') || NONE)
  return rows
}

/** Issue 本文の `- store-id: xxx` を読む。 */
function storeIdOf(issue: ReportIssue | undefined): string | undefined {
  return issue?.body.match(/^- store-id: (\S+)/m)?.[1]
}

export function buildReportPrBody(input: ReportPrBodyInput): string {
  const { before, after, stores, scraped, reports } = input
  const reflected = [...new Set(input.reflected)]
  const reportByNumber = new Map(reports.map((r) => [r.number, r]))

  const official = new Map(stores.map((s) => [s.id, s]))
  const base = applyOverrides(stores, scraped)
  const beforeById = new Map(applyOverrides(base, before).map((s) => [s.id, s]))
  const afterById = new Map(applyOverrides(base, after).map((s) => [s.id, s]))
  const nameOf = (id: string): string => cell(afterById.get(id)?.name ?? id)

  const announced = detectChanges(before.overrides, after.overrides).filter(
    (c) => c.entry.source === 'admin' && (c.counts || c.pos || c.details),
  )
  const announcedIds = new Set(announced.map((c) => c.id))
  const tweet = (id: string): string => (announcedIds.has(id) ? '🐦 要' : '不要')
  const issuesOf = (id: string): string =>
    reflected
      .filter((n) => storeIdOf(reportByNumber.get(n)) === id)
      .map((n) => `#${n}`)
      .join(' ')

  const countRows: string[] = []
  const infoBlocks: string[] = []
  const shownIds = new Set<string>()

  const ids = new Set([...Object.keys(before.overrides), ...Object.keys(after.overrides)])
  for (const id of ids) {
    if (deepEqual(before.overrides[id], after.overrides[id])) continue
    const b = beforeById.get(id)
    const a = afterById.get(id)
    if (!a || !b) continue

    for (const game of GAME_TITLES) {
      const from = b.machineCounts?.[game]
      const to = a.machineCounts?.[game]
      const wasConfirmed = isConfirmed(b.countSources?.[game])
      const nowConfirmed = isConfirmed(a.countSources?.[game])
      if (from === to && wasConfirmed === nowConfirmed) continue
      const diff = (to ?? 0) - (from ?? 0)
      const delta = diff === 0 ? '±0' : diff > 0 ? `+${diff}` : `−${-diff}`
      const officialValue = officialCount(official.get(id), game)
      countRows.push(
        `| ${nameOf(id)} | ${getGameLabel(game)} | ${from === undefined ? NONE : `${from}台`} | ` +
          `${to === undefined ? NONE : `**${to}台**`} | ${delta} | ${officialValue > 0 ? `${officialValue}台` : NONE} | ` +
          `${wasConfirmed === nowConfirmed ? '' : `${confidence(wasConfirmed)} → `}${confidence(nowConfirmed)} | ` +
          `${tweet(id)} | ${issuesOf(id) || NONE} |`,
      )
      shownIds.add(id)
    }

    const entryConfirmed = isConfirmed(after.overrides[id]?.source)
    const rows = infoRows(b, a, entryConfirmed)
    if (rows.length === 0) continue
    shownIds.add(id)
    infoBlocks.push(
      [
        `### ${[nameOf(id), issuesOf(id)].filter(Boolean).join(' ')}`,
        `${confidence(entryConfirmed)} ／ ツイート: ${tweet(id)}`,
        '',
        '| 項目 | 変更前 | 変更後 |',
        '|---|---|---|',
        ...rows.map((r) => `| ${r.label} | ${r.before} | ${r.after} |`),
      ].join('\n'),
    )
  }

  const out: string[] = []
  if (announced.length > 0) {
    const thanks = collectThanks(announced, before.overrides, reports, nameOf).map(
      (p) => `\`${p.handle ? `@${p.handle}` : p.raw.replace(/`/g, '')}\``,
    )
    out.push(
      `## 🐦 ツイート: 必要（${announced.length}店）`,
      '',
      'マージすると下書き Issue が作られます。',
      '',
      `- 対象: ${announced.map((c) => nameOf(c.id)).join('、')}`,
      `- お礼メンション: ${thanks.join(' ') || 'なし'}`,
    )
  } else {
    out.push('## ツイート: 不要', '', '確定情報の変更がないため、下書き Issue は作られません。')
  }

  out.push('', '## 台数の変更', '')
  if (countRows.length > 0) {
    out.push(
      '| 店舗 | ゲーム | 変更前 | 変更後 | 増減 | 公式 | 確度 | ツイート | Issue |',
      '|---|---|---|---|---|---|---|---|---|',
      ...countRows,
    )
  } else {
    out.push('なし')
  }

  out.push('', '## 店舗情報の変更', '', infoBlocks.length > 0 ? infoBlocks.join('\n\n') : 'なし')

  const unchanged = reflected.filter((n) => !shownIds.has(storeIdOf(reportByNumber.get(n)) ?? ''))
  if (unchanged.length > 0) {
    out.push('', '## 地図の表示が変わらない報告', '', 'すでに反映済みか、今の値と同じです。マージで閉じます。', '')
    for (const n of unchanged) {
      const id = storeIdOf(reportByNumber.get(n))
      out.push(`- #${n}${id ? ` ${nameOf(id)}` : ''}`)
    }
  }

  out.push(
    '',
    '## 閉じる Issue',
    '',
    ...reflected.map((n) => `Closes #${n}`),
    '',
    '---',
    'アプリ内「情報を提供」フォームからの報告を自動反映した PR です。マージすると上の Issue が閉じ、本番に反映されます。',
  )
  return out.join('\n') + '\n'
}

function main(): void {
  const args: Record<string, string> = {}
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1]
  for (const key of ['base', 'reports', 'issues', 'out']) {
    if (!args[key]) throw new Error(`--${key} を指定してください`)
  }

  const data = path.join(process.cwd(), 'src', 'data')
  const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf-8')) as T
  const body = buildReportPrBody({
    before: readJson(args.base),
    after: readJson(args.after ?? path.join(data, 'overrides.json')),
    stores: readJson<{ stores: Store[] }>(path.join(data, 'stores.json')).stores,
    scraped: readJson(path.join(data, 'scrape-attributes.json')),
    reports: readJson(args.reports),
    reflected: readFileSync(args.issues, 'utf-8')
      .split('\n')
      .map((line) => Number(line.replace(/\D/g, '')))
      .filter((n) => n > 0),
  })
  writeFileSync(args.out, body, 'utf-8')
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) main()
