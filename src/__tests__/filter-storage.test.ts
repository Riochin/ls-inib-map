import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  FILTER_STORAGE_KEY,
  STORE_FILTER_STORAGE_KEY,
  loadSavedFilter,
  saveFilter,
  loadSavedStoreFilter,
  saveStoreFilter,
  parseFilterFromSearch,
  buildFilterQueryUrl,
  parseStoreFilterFromSearch,
  buildStoreFilterQueryUrl,
  parseStoreIdFromSearch,
  buildStoreQueryUrl,
} from '@/lib/filter-storage'
import { EMPTY_STORE_FILTER, EMPTY_FACILITY_FILTER } from '@/types/store'
import type { StoreFilter, AddressIndex } from '@/types/store'

/** 最小のインメモリ localStorage モック。 */
function createStorageMock(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial))
  return {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value)
    }),
    removeItem: vi.fn((key: string) => {
      store.delete(key)
    }),
    clear: vi.fn(() => store.clear()),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('loadSavedFilter', () => {
  it('未保存のときは null を返す', () => {
    vi.stubGlobal('localStorage', createStorageMock())
    expect(loadSavedFilter()).toBeNull()
  })

  it('保存済みの有効なタブ値を返す', () => {
    vi.stubGlobal('localStorage', createStorageMock({ [FILTER_STORAGE_KEY]: 'jojo-ls' }))
    expect(loadSavedFilter()).toBe('jojo-ls')
  })

  it('不正な値が保存されている場合は null を返す（破損データ防御）', () => {
    vi.stubGlobal('localStorage', createStorageMock({ [FILTER_STORAGE_KEY]: 'bogus' }))
    expect(loadSavedFilter()).toBeNull()
  })

  it('localStorage が例外を投げる環境（プライベートモード等）では null を返す', () => {
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => {
        throw new Error('SecurityError')
      }),
    })
    expect(loadSavedFilter()).toBeNull()
  })
})

describe('saveFilter', () => {
  it('指定したタブ値を正しいキーで保存する', () => {
    const mock = createStorageMock()
    vi.stubGlobal('localStorage', mock)
    saveFilter('gundam-exvs')
    expect(mock.setItem).toHaveBeenCalledWith(FILTER_STORAGE_KEY, 'gundam-exvs')
  })

  it('localStorage が例外を投げても throw しない（選択は呼び出し側で反映済み）', () => {
    vi.stubGlobal('localStorage', {
      setItem: vi.fn(() => {
        throw new Error('QuotaExceededError')
      }),
    })
    expect(() => saveFilter('all')).not.toThrow()
  })
})

const SAMPLE_FILTER: StoreFilter = {
  address: { region: '関東', prefectures: ['東京都'], cities: ['新宿区'], wards: [] },
  facility: {
    minMachines: 3,
    hasStreaming: true,
    hasRecording: false,
    hasSmoking: true,
    openOnly: true,
    hasUnlimited: true,
  },
  completeness: 'poor',
}

describe('loadSavedStoreFilter', () => {
  it('未保存のときは null を返す', () => {
    vi.stubGlobal('localStorage', createStorageMock())
    expect(loadSavedStoreFilter()).toBeNull()
  })

  it('保存した統合フィルターを往復で復元する', () => {
    const mock = createStorageMock()
    vi.stubGlobal('localStorage', mock)
    saveStoreFilter(SAMPLE_FILTER)
    expect(loadSavedStoreFilter()).toEqual(SAMPLE_FILTER)
  })

  it('壊れた JSON は null を返す', () => {
    vi.stubGlobal('localStorage', createStorageMock({ [STORE_FILTER_STORAGE_KEY]: '{bogus' }))
    expect(loadSavedStoreFilter()).toBeNull()
  })

  it('オブジェクトでない JSON は null を返す', () => {
    vi.stubGlobal('localStorage', createStorageMock({ [STORE_FILTER_STORAGE_KEY]: '"x"' }))
    expect(loadSavedStoreFilter()).toBeNull()
  })

  it('部分破損（minMachines が文字列）は当該のみ既定へ正規化し他は生存', () => {
    const broken = JSON.stringify({
      address: { region: '関東', prefectures: [], cities: [], wards: [] },
      facility: { ...EMPTY_STORE_FILTER.facility, minMachines: 'abc', hasStreaming: true },
      completeness: 'rich',
    })
    vi.stubGlobal('localStorage', createStorageMock({ [STORE_FILTER_STORAGE_KEY]: broken }))
    const result = loadSavedStoreFilter()
    expect(result?.facility.minMachines).toBeNull()
    expect(result?.facility.hasStreaming).toBe(true)
    expect(result?.address.region).toBe('関東')
    expect(result?.completeness).toBe('rich')
  })

  it('不正な completeness は all に矯正する', () => {
    const broken = JSON.stringify({ ...EMPTY_STORE_FILTER, completeness: 'xxx' })
    vi.stubGlobal('localStorage', createStorageMock({ [STORE_FILTER_STORAGE_KEY]: broken }))
    expect(loadSavedStoreFilter()?.completeness).toBe('all')
  })

  it('cities に非文字列が混ざると文字列のみ残す', () => {
    const broken = JSON.stringify({
      address: { region: null, prefectures: ['東京都'], cities: [1, '新宿区', null], wards: [] },
      facility: EMPTY_STORE_FILTER.facility,
      completeness: 'all',
    })
    vi.stubGlobal('localStorage', createStorageMock({ [STORE_FILTER_STORAGE_KEY]: broken }))
    expect(loadSavedStoreFilter()?.address.cities).toEqual(['新宿区'])
  })

  it('localStorage が例外を投げる環境では null を返す', () => {
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => {
        throw new Error('SecurityError')
      }),
    })
    expect(loadSavedStoreFilter()).toBeNull()
  })

  it('旧スキーマ（単一 prefecture 文字列・prefectures なし）でもクラッシュせず安全に取り込む', () => {
    // 複数選択化より前のバージョンが書いた可能性のあるデータ形
    const legacy = JSON.stringify({
      address: { region: '関東', prefecture: '東京都', cities: ['新宿区'] },
      facility: { hasStreaming: true },
      completeness: 'rich',
    })
    vi.stubGlobal('localStorage', createStorageMock({ [STORE_FILTER_STORAGE_KEY]: legacy }))
    const result = loadSavedStoreFilter()
    // 未知の prefecture キーは黙って捨て（prefectures は空）、有効な値は活かす
    expect(result?.address.prefectures).toEqual([])
    expect(result?.address.region).toBe('関東')
    expect(result?.address.cities).toEqual(['新宿区'])
    expect(result?.facility.hasStreaming).toBe(true)
    expect(result?.completeness).toBe('rich')
  })
})

describe('saveStoreFilter', () => {
  it('専用キーで JSON 保存する', () => {
    const mock = createStorageMock()
    vi.stubGlobal('localStorage', mock)
    saveStoreFilter(EMPTY_STORE_FILTER)
    expect(mock.setItem).toHaveBeenCalledWith(STORE_FILTER_STORAGE_KEY, JSON.stringify(EMPTY_STORE_FILTER))
  })

  it('既存のタブ用キーとは別キーで保存する（衝突しない）', () => {
    const mock = createStorageMock({ [FILTER_STORAGE_KEY]: 'jojo-ls' })
    vi.stubGlobal('localStorage', mock)
    saveStoreFilter(SAMPLE_FILTER)
    // タブ用キーは loadSavedFilter で従来通り読める
    expect(loadSavedFilter()).toBe('jojo-ls')
  })

  it('localStorage が例外を投げても throw しない', () => {
    vi.stubGlobal('localStorage', {
      setItem: vi.fn(() => {
        throw new Error('QuotaExceededError')
      }),
    })
    expect(() => saveStoreFilter(EMPTY_STORE_FILTER)).not.toThrow()
  })
})

describe('parseFilterFromSearch', () => {
  it('?game= が無ければ null', () => {
    expect(parseFilterFromSearch('')).toBeNull()
  })

  it('?game= が不正値なら null', () => {
    expect(parseFilterFromSearch('?game=foo')).toBeNull()
  })

  it('?game=jojo-ls を返す', () => {
    expect(parseFilterFromSearch('?game=jojo-ls')).toBe('jojo-ls')
  })

  it('他のパラメータと併存していても読める', () => {
    expect(parseFilterFromSearch('?store=abc&game=gundam-exvs')).toBe('gundam-exvs')
  })
})

describe('buildFilterQueryUrl', () => {
  it('all では ?game= を付けない（既定値は URL に載せない）', () => {
    expect(buildFilterQueryUrl('https://example.com/', 'all')).toBe('/')
  })

  it('jojo-ls では ?game=jojo-ls を付ける', () => {
    expect(buildFilterQueryUrl('https://example.com/', 'jojo-ls')).toBe('/?game=jojo-ls')
  })

  it('既存の ?game= を新しい値で上書きする', () => {
    expect(buildFilterQueryUrl('https://example.com/?game=jojo-ls', 'gundam-exvs')).toBe(
      '/?game=gundam-exvs'
    )
  })

  it('他のクエリパラメータ（?store= 等）は維持する', () => {
    expect(buildFilterQueryUrl('https://example.com/?store=abc', 'jojo-ls')).toBe(
      '/?store=abc&game=jojo-ls'
    )
  })

  it('all に戻すとき、他のクエリパラメータは維持しつつ ?game= だけ外す', () => {
    expect(buildFilterQueryUrl('https://example.com/?store=abc&game=jojo-ls', 'all')).toBe(
      '/?store=abc'
    )
  })
})

/** URL 検証用の最小の住所インデックス（東京都の市区と、横浜市の区だけ）。 */
const URL_INDEX: AddressIndex = {
  prefectureCities: new Map([
    ['東京都', ['新宿区', '八王子市']],
    ['神奈川県', ['横浜市', '川崎市']],
  ]),
  cityWards: new Map([
    ['神奈川県|横浜市', ['中区', '港北区']],
    ['神奈川県|川崎市', ['川崎区']],
  ]),
  storeAddresses: new Map(),
}

/** 組み立てた URL（パス＋検索文字列）をパースし直す。 */
function roundTrip(filter: StoreFilter): StoreFilter | null {
  const built = buildStoreFilterQueryUrl('https://example.com/', filter)
  return parseStoreFilterFromSearch(new URL(built, 'https://example.com').search, URL_INDEX)
}

function withFilter(patch: {
  address?: Partial<StoreFilter['address']>
  facility?: Partial<StoreFilter['facility']>
  completeness?: StoreFilter['completeness']
}): StoreFilter {
  return {
    address: { ...EMPTY_STORE_FILTER.address, ...patch.address },
    facility: { ...EMPTY_FACILITY_FILTER, ...patch.facility },
    completeness: patch.completeness ?? 'all',
  }
}

describe('buildStoreFilterQueryUrl / parseStoreFilterFromSearch の往復', () => {
  it('地方だけ', () => {
    const filter = withFilter({ address: { region: '関東' } })
    expect(roundTrip(filter)).toEqual(filter)
  })

  it('複数の都道府県', () => {
    const filter = withFilter({ address: { region: '関東', prefectures: ['東京都', '神奈川県'] } })
    expect(roundTrip(filter)).toEqual(filter)
  })

  it('市区と区', () => {
    const filter = withFilter({
      address: { prefectures: ['神奈川県'], cities: ['横浜市', '川崎市'], wards: ['中区', '川崎区'] },
    })
    expect(roundTrip(filter)).toEqual(filter)
  })

  it('設備・充実度を全部入れても戻る', () => {
    const filter = withFilter({
      address: { region: '関東', prefectures: ['東京都'], cities: ['新宿区'] },
      facility: {
        minMachines: 4,
        hasStreaming: true,
        hasRecording: true,
        hasSmoking: true,
        openOnly: true,
        hasUnlimited: true,
      },
      completeness: 'poor',
    })
    expect(roundTrip(filter)).toEqual(filter)
  })

  it('人が読める形で URL に載る', () => {
    const built = buildStoreFilterQueryUrl(
      'https://example.com/',
      withFilter({
        address: { prefectures: ['東京都', '神奈川県'] },
        facility: { minMachines: 4, hasStreaming: true },
        completeness: 'rich',
      }),
    )
    expect(decodeURIComponent(built)).toBe('/?pref=東京都&pref=神奈川県&min=4&stream=1&info=rich')
  })
})

describe('buildStoreFilterQueryUrl', () => {
  it('既定値（未絞り込み）なら何も付けない', () => {
    expect(buildStoreFilterQueryUrl('https://example.com/', EMPTY_STORE_FILTER)).toBe('/')
  })

  it('既定値に戻すと絞り込みのキーだけが消える', () => {
    const url = 'https://example.com/?game=jojo-ls&pref=%E6%9D%B1%E4%BA%AC%E9%83%BD&stream=1&min=4&info=rich&store=abc'
    expect(buildStoreFilterQueryUrl(url, EMPTY_STORE_FILTER)).toBe('/?game=jojo-ls&store=abc')
  })

  it('他のクエリ（game・store・utm）とハッシュを壊さない', () => {
    const built = buildStoreFilterQueryUrl(
      'https://example.com/?game=gundam-exvs&store=abc&utm_source=x#top',
      withFilter({ facility: { openOnly: true } }),
    )
    expect(built).toBe('/?game=gundam-exvs&store=abc&utm_source=x&open=1#top')
  })

  it('前の条件を残さず置き換える', () => {
    const built = buildStoreFilterQueryUrl(
      'https://example.com/?region=%E9%96%A2%E6%9D%B1&stream=1',
      withFilter({ facility: { hasRecording: true } }),
    )
    expect(built).toBe('/?rec=1')
  })
})

describe('parseStoreFilterFromSearch', () => {
  it('絞り込みのキーが1つも無ければ null（localStorage へ回す）', () => {
    expect(parseStoreFilterFromSearch('', URL_INDEX)).toBeNull()
    expect(parseStoreFilterFromSearch('?game=jojo-ls&store=abc&utm_source=x', URL_INDEX)).toBeNull()
  })

  it('知らない地方は捨てる', () => {
    expect(parseStoreFilterFromSearch('?region=関西', URL_INDEX)?.address.region).toBeNull()
  })

  it('知らない都道府県・地方に属さない都道府県は捨てる', () => {
    const result = parseStoreFilterFromSearch('?region=関東&pref=大阪府&pref=東京都&pref=東京', URL_INDEX)
    expect(result?.address).toEqual({ region: '関東', prefectures: ['東京都'], cities: [], wards: [] })
  })

  it('同じ都道府県の重複はまとめる', () => {
    expect(parseStoreFilterFromSearch('?pref=東京都&pref=東京都', URL_INDEX)?.address.prefectures).toEqual([
      '東京都',
    ])
  })

  it('都道府県が1つでなければ市区・区は捨てる', () => {
    const result = parseStoreFilterFromSearch(
      '?pref=東京都&pref=神奈川県&city=新宿区&city=横浜市&ward=中区',
      URL_INDEX,
    )
    expect(result?.address.cities).toEqual([])
    expect(result?.address.wards).toEqual([])
  })

  it('その県に無い市区、選んだ市区に無い区は捨てる', () => {
    const result = parseStoreFilterFromSearch(
      '?pref=神奈川県&city=横浜市&city=新宿区&ward=中区&ward=川崎区&ward=港区',
      URL_INDEX,
    )
    expect(result?.address.cities).toEqual(['横浜市'])
    expect(result?.address.wards).toEqual(['中区'])
  })

  it('市区が無ければ区は捨てる', () => {
    expect(parseStoreFilterFromSearch('?pref=神奈川県&ward=中区', URL_INDEX)?.address.wards).toEqual([])
  })

  it.each(['abc', '0', '-1', '2.5', '', '1e3', ' 4'])('最低台数 min=%s は捨てる', (min) => {
    expect(parseStoreFilterFromSearch(`?min=${encodeURIComponent(min)}`, URL_INDEX)?.facility.minMachines).toBeNull()
  })

  it('スイッチは 1 のときだけ ON', () => {
    const result = parseStoreFilterFromSearch('?stream=true&rec=0&smoke=1&open=yes', URL_INDEX)
    expect(result?.facility).toEqual({ ...EMPTY_FACILITY_FILTER, hasSmoking: true })
  })

  it('知らない充実度は「すべて」にする', () => {
    expect(parseStoreFilterFromSearch('?info=xyz', URL_INDEX)?.completeness).toBe('all')
  })

  it('不正値だけのリンクは既定の空フィルタになる（前回の条件は混ぜない）', () => {
    expect(parseStoreFilterFromSearch('?region=foo&min=abc', URL_INDEX)).toEqual(EMPTY_STORE_FILTER)
  })
})

describe('parseStoreIdFromSearch', () => {
  it('?store= が無い・空なら null', () => {
    expect(parseStoreIdFromSearch('')).toBeNull()
    expect(parseStoreIdFromSearch('?store=')).toBeNull()
  })

  it('店舗 ID を返す', () => {
    expect(parseStoreIdFromSearch('?game=jojo-ls&store=00456c4ef216')).toBe('00456c4ef216')
  })
})

describe('buildStoreQueryUrl', () => {
  it('店を開くと ?store= を付ける', () => {
    expect(buildStoreQueryUrl('https://example.com/', 'abc')).toBe('/?store=abc')
  })

  it('別の店に切り替えると置き換える', () => {
    expect(buildStoreQueryUrl('https://example.com/?store=abc', 'def')).toBe('/?store=def')
  })

  it('閉じると ?store= だけを外し、ゲームタブ・絞り込み条件・ハッシュは残す', () => {
    expect(
      buildStoreQueryUrl('https://example.com/?game=jojo-ls&store=abc&pref=%E6%9D%B1%E4%BA%AC%E9%83%BD&stream=1#x', null),
    ).toBe('/?game=jojo-ls&pref=%E6%9D%B1%E4%BA%AC%E9%83%BD&stream=1#x')
  })

  it('タブ・絞り込みの書き込みと組み合わせても互いのキーを壊さない', () => {
    let path = buildStoreQueryUrl('https://example.com/', 'abc')
    path = buildFilterQueryUrl(`https://example.com${path}`, 'gundam-exvs')
    path = buildStoreFilterQueryUrl(`https://example.com${path}`, withFilter({ facility: { openOnly: true } }))
    expect(path).toBe('/?store=abc&game=gundam-exvs&open=1')
    path = buildStoreQueryUrl(`https://example.com${path}`, null)
    expect(path).toBe('/?game=gundam-exvs&open=1')
  })
})
