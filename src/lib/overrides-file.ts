import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { OverridesFile, OverrideEntry } from '@/types/overrides'
import { sanitizeOverrideEntry } from '@/lib/override-entry'

/**
 * 手動オーバーライド（src/data/overrides.json）のファイル読み込み。
 *
 * Node の `fs` を使うサーバー専用モジュール。管理画面のページ（初期表示）と
 * `/api/overrides`（再読み込み・保存）の両方から使う。
 */

export const OVERRIDES_PATH = path.join(process.cwd(), 'src', 'data', 'overrides.json')

export async function readOverrides(): Promise<OverridesFile> {
  try {
    const raw = await fs.readFile(OVERRIDES_PATH, 'utf-8')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { overrides: {} }
    const overridesRaw = (parsed as Record<string, unknown>).overrides
    if (!overridesRaw || typeof overridesRaw !== 'object') return { overrides: {} }
    // 1件の不正エントリでファイル全体を破棄しないよう、個別にスキップする
    const overrides: Record<string, OverrideEntry> = {}
    for (const [id, entryRaw] of Object.entries(overridesRaw as Record<string, unknown>)) {
      const entry = sanitizeOverrideEntry(entryRaw)
      if (entry) overrides[id] = entry
    }
    return { overrides }
  } catch {
    return { overrides: {} }
  }
}
