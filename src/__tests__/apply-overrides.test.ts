import { describe, it, expect, vi, afterEach } from 'vitest'
import { applyOverrides } from '@/lib/apply-overrides'
import type { Store } from '@/types/store'
import type { OverridesFile } from '@/types/overrides'

function makeStore(extra: Partial<Store> = {}): Store {
  return {
    id: 'abc123',
    name: '店',
    address: '東京都',
    lat: 35.68,
    lng: 139.77,
    games: ['jojo-ls', 'gundam-exvs'],
    machineCounts: { 'jojo-ls': 4, 'gundam-exvs': 9 },
    ...extra,
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('applyOverrides', () => {
  it('overrideが空なら入力をそのまま返す（同一参照）', () => {
    const stores = [makeStore()]
    expect(applyOverrides(stores, { overrides: {} })).toBe(stores)
  })

  it('台数を上書きし、そのゲームの出どころを countSources に記録する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'user-report', machineCounts: { 'gundam-exvs': 7 } } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.machineCounts).toEqual({ 'jojo-ls': 4, 'gundam-exvs': 7 })
    expect(store.countSources).toEqual({ 'gundam-exvs': 'user-report' })
  })

  it('上書きしていないゲームには countSources を付けない（=公式扱い）', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', machineCounts: { 'jojo-ls': 3 } } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.countSources).toEqual({ 'jojo-ls': 'admin' })
    expect(store.countSources?.['gundam-exvs']).toBeUndefined()
  })

  it('台数以外のフィールド（closed・name）も適用する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', closed: true, name: '新名称' } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.closed).toBe(true)
    expect(store.name).toBe('新名称')
  })

  it('位置(lat/lng)を上書きすると approximateLocation を解除する（手動補正＝確定）', () => {
    const stores = [makeStore({ approximateLocation: true })]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', lat: 36.0, lng: 137.0 } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.lat).toBe(36.0)
    expect(store.lng).toBe(137.0)
    expect(store.approximateLocation).toBe(false)
  })

  it('位置を上書きしなければ approximateLocation はそのまま維持する', () => {
    const stores = [makeStore({ approximateLocation: true })]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', machineCounts: { 'jojo-ls': 3 } } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.approximateLocation).toBe(true)
  })

  it('updatedAt は infoUpdatedAt として Store に載る', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: {
        abc123: { source: 'admin', updatedAt: '2026-06-10T00:00:00.000Z', machineCounts: { 'jojo-ls': 3 } },
      },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.infoUpdatedAt).toBe('2026-06-10T00:00:00.000Z')
  })

  it('updatedAt が無ければ infoUpdatedAt は未設定', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', machineCounts: { 'jojo-ls': 3 } } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.infoUpdatedAt).toBeUndefined()
  })

  it('複数ゲームの台数を同時に上書きできる', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: {
        abc123: { source: 'admin', machineCounts: { 'jojo-ls': 2, 'gundam-exvs': 6 } },
      },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.machineCounts).toEqual({ 'jojo-ls': 2, 'gundam-exvs': 6 })
    expect(store.countSources).toEqual({ 'jojo-ls': 'admin', 'gundam-exvs': 'admin' })
  })

  it('どの店舗にも当たらない override ID は console.warn する', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const stores = [makeStore()]
    applyOverrides(stores, {
      overrides: { nope999: { source: 'user-report', note: '謎の店', machineCounts: { 'jojo-ls': 1 } } },
    })
    expect(warn).toHaveBeenCalledOnce()
    expect(warn.mock.calls[0][0]).toContain('nope999')
    expect(warn.mock.calls[0][0]).toContain('謎の店')
  })

  it('入力の Store オブジェクトを破壊しない', () => {
    const stores = [makeStore()]
    const before = structuredClone(stores[0])
    applyOverrides(stores, {
      overrides: { abc123: { source: 'user-report', machineCounts: { 'gundam-exvs': 7 } } },
    })
    expect(stores[0]).toEqual(before)
  })
})

describe('applyOverrides - 新属性（attributeSources）', () => {
  it('businessHours を OverrideEntry から Store に適用する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', businessHours: '10:00-23:00' } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.businessHours).toBe('10:00-23:00')
  })

  it('floor を適用する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', floor: '2F' } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.floor).toBe('2F')
  })

  it('floorByGame をゲーム別に適用し、出どころを floor に記録する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: {
        abc123: { source: 'admin', floorByGame: { 'jojo-ls': '2F', 'gundam-exvs': '3F' } },
      },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.floorByGame).toEqual({ 'jojo-ls': '2F', 'gundam-exvs': '3F' })
    expect(store.attributeSources?.floor).toBe('admin')
  })

  it('floorByGame は既存ゲーム値を保持しつつ指定ゲームのみ上書きする', () => {
    const stores = [makeStore({ floorByGame: { 'jojo-ls': '1F', 'gundam-exvs': '1F' } })]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'user-report', floorByGame: { 'gundam-exvs': '4F' } } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.floorByGame).toEqual({ 'jojo-ls': '1F', 'gundam-exvs': '4F' })
  })

  it('smoking を適用する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'user-report', smoking: 'no' } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.smoking).toBe('no')
  })

  it('payments 配列を適用する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', payments: ['Suica', 'PayPay'] } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.payments).toEqual(['Suica', 'PayPay'])
  })

  it('hasRecordingByGame をゲーム別に適用し、出どころを記録する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', hasRecordingByGame: { 'gundam-exvs': 'yes' } } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.hasRecordingByGame).toEqual({ 'gundam-exvs': 'yes' })
    expect(store.attributeSources?.hasRecordingByGame).toBe('admin')
  })

  it('hasStreamingByGame をゲーム別に適用し、出どころを記録する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'user-report', hasStreamingByGame: { 'jojo-ls': 'unknown' } } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.hasStreamingByGame).toEqual({ 'jojo-ls': 'unknown' })
    expect(store.attributeSources?.hasStreamingByGame).toBe('user-report')
  })

  it('hasRecordingByGame は既存ゲーム値を保持しつつ指定ゲームのみ上書きする', () => {
    const stores = [makeStore({ hasRecordingByGame: { 'jojo-ls': 'no', 'gundam-exvs': 'no' } })]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'user-report', hasRecordingByGame: { 'gundam-exvs': 'yes' } } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.hasRecordingByGame).toEqual({ 'jojo-ls': 'no', 'gundam-exvs': 'yes' })
  })

  it('attributeSources でフィールド個別に出どころを上書きできる（既定は entry.source）', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: {
        abc123: {
          source: 'user-report',
          businessHours: '10:00-23:00',
          floor: '2F',
          // フロアだけ運営確認済み。営業時間は既定（user-report）のまま。
          attributeSources: { floor: 'admin' },
        },
      },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.attributeSources?.floor).toBe('admin')
    expect(store.attributeSources?.businessHours).toBe('user-report')
  })

  it('countSources でゲーム別台数の出どころを個別に上書きできる', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: {
        abc123: {
          source: 'user-report',
          machineCounts: { 'jojo-ls': 3, 'gundam-exvs': 8 },
          // イニブ台数だけ運営確認済み。ラスサバは既定（user-report）。
          countSources: { 'gundam-exvs': 'admin' },
        },
      },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.countSources?.['gundam-exvs']).toBe('admin')
    expect(store.countSources?.['jojo-ls']).toBe('user-report')
  })

  it('floorByGame の出どころも attributeSources.floor で上書きできる', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: {
        abc123: {
          source: 'user-report',
          floorByGame: { 'jojo-ls': '2F', 'gundam-exvs': '3F' },
          attributeSources: { floor: 'admin' },
        },
      },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.attributeSources?.floor).toBe('admin')
  })

  it('適用した属性の source を attributeSources に記録する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: {
        abc123: { source: 'user-report', businessHours: '11:00-22:00', floor: '3F' },
      },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.attributeSources?.businessHours).toBe('user-report')
    expect(store.attributeSources?.floor).toBe('user-report')
  })

  it('source=admin を attributeSources に正しく記録する', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', smoking: 'yes', hasRecordingByGame: { 'jojo-ls': 'no' } } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.attributeSources?.smoking).toBe('admin')
    expect(store.attributeSources?.hasRecordingByGame).toBe('admin')
  })

  it('含まれない属性は attributeSources に記録しない', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', businessHours: '10:00-23:00' } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.attributeSources?.floor).toBeUndefined()
    expect(store.attributeSources?.smoking).toBeUndefined()
  })

  it('全属性を一括適用できる', () => {
    const stores = [makeStore()]
    const file: OverridesFile = {
      overrides: {
        abc123: {
          source: 'admin',
          businessHours: '10:00-23:00',
          floor: '2F',
          smoking: 'no',
          payments: ['Suica'],
          hasRecordingByGame: { 'jojo-ls': 'yes' },
          hasStreamingByGame: { 'gundam-exvs': 'no' },
        },
      },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.businessHours).toBe('10:00-23:00')
    expect(store.floor).toBe('2F')
    expect(store.smoking).toBe('no')
    expect(store.payments).toEqual(['Suica'])
    expect(store.hasRecordingByGame).toEqual({ 'jojo-ls': 'yes' })
    expect(store.hasStreamingByGame).toEqual({ 'gundam-exvs': 'no' })
    const src = store.attributeSources!
    expect(src.businessHours).toBe('admin')
    expect(src.floor).toBe('admin')
    expect(src.smoking).toBe('admin')
    expect(src.payments).toBe('admin')
    expect(src.hasRecordingByGame).toBe('admin')
    expect(src.hasStreamingByGame).toBe('admin')
  })

  it('既存の Store に attributeSources があれば既存値を保持しつつ更新する', () => {
    const stores = [makeStore({ attributeSources: { floor: 'official' } })]
    const file: OverridesFile = {
      overrides: { abc123: { source: 'admin', businessHours: '10:00-23:00' } },
    }
    const [store] = applyOverrides(stores, file)
    expect(store.attributeSources?.floor).toBe('official')
    expect(store.attributeSources?.businessHours).toBe('admin')
  })

  it('入力の Store（新属性含む）を破壊しない', () => {
    const stores = [makeStore({ businessHours: '09:00-21:00', floor: '1F' })]
    const before = structuredClone(stores[0])
    applyOverrides(stores, {
      overrides: { abc123: { source: 'admin', businessHours: '10:00-23:00' } },
    })
    expect(stores[0]).toEqual(before)
  })

  it('無制限台の有無と台数をゲーム単位でマージし、出どころは有無のキーで1つ', () => {
    const stores = [
      makeStore({
        hasUnlimitedByGame: { 'jojo-ls': 'no' },
        unlimitedCountByGame: { 'jojo-ls': 1 },
      }),
    ]
    const file: OverridesFile = {
      overrides: {
        abc123: {
          source: 'user-report',
          hasUnlimitedByGame: { 'gundam-exvs': 'yes' },
          unlimitedCountByGame: { 'gundam-exvs': 4 },
        },
      },
    }
    const [s] = applyOverrides(stores, file)
    expect(s.hasUnlimitedByGame).toEqual({ 'jojo-ls': 'no', 'gundam-exvs': 'yes' })
    expect(s.unlimitedCountByGame).toEqual({ 'jojo-ls': 1, 'gundam-exvs': 4 })
    expect(s.attributeSources).toEqual({ hasUnlimitedByGame: 'user-report' })
  })

  it('店のサービスの有無と内容をゲーム単位でマージし、出どころは有無のキーで1つ', () => {
    const stores = [makeStore({ creditServiceByGame: { 'jojo-ls': 'yes' }, creditServiceNoteByGame: { 'jojo-ls': '100円3クレ' } })]
    const file: OverridesFile = {
      overrides: {
        abc123: {
          source: 'admin',
          creditServiceByGame: { 'gundam-exvs': 'yes' },
          creditServiceNoteByGame: { 'gundam-exvs': '100円2クレ' },
          rentalByGame: { 'gundam-exvs': 'no' },
        },
      },
    }
    const [s] = applyOverrides(stores, file)
    expect(s.creditServiceByGame).toEqual({ 'jojo-ls': 'yes', 'gundam-exvs': 'yes' })
    expect(s.creditServiceNoteByGame).toEqual({ 'jojo-ls': '100円3クレ', 'gundam-exvs': '100円2クレ' })
    expect(s.rentalByGame).toEqual({ 'gundam-exvs': 'no' })
    expect(s.attributeSources).toEqual({ creditServiceByGame: 'admin', rentalByGame: 'admin' })
  })
})

describe('applyOverrides - 台数の基準値（ADR-0009）', () => {
  const ov = (entry: OverridesFile['overrides'][string]): OverridesFile => ({ overrides: { abc123: entry } })

  it('公式の台数が基準値と同じなら上書きを使う', () => {
    const [s] = applyOverrides(
      [makeStore({ machineCounts: { 'jojo-ls': 5 } })],
      ov({ source: 'admin', machineCounts: { 'jojo-ls': 4 }, countBaselines: { 'jojo-ls': 5 } }),
    )
    expect(s.machineCounts?.['jojo-ls']).toBe(4)
    expect(s.countSources?.['jojo-ls']).toBe('admin')
  })

  it('公式が 5→2 に減ったら上書きを使わず公式の 2 を出し、出どころも上書きしない', () => {
    const [s] = applyOverrides(
      [makeStore({ machineCounts: { 'jojo-ls': 2 } })],
      ov({ source: 'admin', machineCounts: { 'jojo-ls': 4 }, countBaselines: { 'jojo-ls': 5 } }),
    )
    expect(s.machineCounts?.['jojo-ls']).toBe(2)
    expect(s.countSources?.['jojo-ls']).toBeUndefined()
  })

  it('公式の台数が無くなったら、台数なし（不明）のまま出す', () => {
    const [s] = applyOverrides(
      [makeStore({ machineCounts: undefined })],
      ov({ source: 'admin', machineCounts: { 'jojo-ls': 4 }, countBaselines: { 'jojo-ls': 5 } }),
    )
    expect(s.machineCounts?.['jojo-ls']).toBeUndefined()
  })

  it('公式が増えた場合も上書きを使わない', () => {
    const [s] = applyOverrides(
      [makeStore({ machineCounts: { 'jojo-ls': 6 } })],
      ov({ source: 'admin', machineCounts: { 'jojo-ls': 4 }, countBaselines: { 'jojo-ls': 5 } }),
    )
    expect(s.machineCounts?.['jojo-ls']).toBe(6)
  })

  it('基準値が無い上書き（移行前のデータ）はこれまでどおり使う', () => {
    const [s] = applyOverrides(
      [makeStore({ machineCounts: { 'jojo-ls': 2 } })],
      ov({ source: 'admin', machineCounts: { 'jojo-ls': 4 } }),
    )
    expect(s.machineCounts?.['jojo-ls']).toBe(4)
  })

  it('古くなったゲームだけ外し、もう一方のゲームと台数以外の項目は使う', () => {
    const [s] = applyOverrides(
      [makeStore({ machineCounts: { 'jojo-ls': 2, 'gundam-exvs': 9 } })],
      ov({
        source: 'admin',
        machineCounts: { 'jojo-ls': 4, 'gundam-exvs': 8 },
        countBaselines: { 'jojo-ls': 5, 'gundam-exvs': 9 },
        businessHours: '10:00-23:00',
        remarks: '2Fに移動',
      }),
    )
    expect(s.machineCounts).toEqual({ 'jojo-ls': 2, 'gundam-exvs': 8 })
    expect(s.countSources).toEqual({ 'gundam-exvs': 'admin' })
    expect(s.businessHours).toBe('10:00-23:00')
    expect(s.remarks).toBe('2Fに移動')
  })
})
