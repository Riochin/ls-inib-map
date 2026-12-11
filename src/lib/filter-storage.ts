import type {
  FilterOption,
  StoreFilter,
  AddressFilter,
  AddressIndex,
  FacilityFilter,
  CompletenessLevel,
} from '@/types/store'
import { PREFECTURES } from '@/lib/address-parser'
import { REGIONS, prefecturesOfRegion } from '@/lib/region'

/** 前回開いていたフィルタタブを記憶する localStorage キー（`ls-exvs-` 接頭辞で統一）。 */
export const FILTER_STORAGE_KEY = 'ls-exvs-filter'

/** 統合フィルタ（住所＋設備＋充実度）を記憶する localStorage キー。 */
export const STORE_FILTER_STORAGE_KEY = 'ls-exvs-store-filter'

const VALID_FILTERS: readonly FilterOption[] = ['all', 'jojo-ls', 'gundam-exvs']

function isFilterOption(value: string | null): value is FilterOption {
  return value !== null && (VALID_FILTERS as readonly string[]).includes(value)
}

/** URL クエリパラメータ名（タブ切替の共有・ブックマーク用。`?game=jojo-ls` 等）。 */
export const FILTER_QUERY_PARAM = 'game'

/**
 * URL（`?game=`）からフィルタタブを読み出す。未指定・不正値では null。
 * `all` は既定値のため URL には載せない（{@link buildFilterQueryUrl} 参照）。
 */
export function parseFilterFromSearch(search: string): FilterOption | null {
  const value = new URLSearchParams(search).get(FILTER_QUERY_PARAM)
  return isFilterOption(value) ? value : null
}

/**
 * 現在の URL に対し、フィルタタブを反映した URL 文字列を組み立てる。
 * `all`（既定値）では `?game=` を外し、それ以外では `?game=<filter>` を付与する。
 * `?store=` 等の他のクエリパラメータはそのまま維持する。
 */
export function buildFilterQueryUrl(currentUrl: string, filter: FilterOption): string {
  const url = new URL(currentUrl)
  if (filter === 'all') {
    url.searchParams.delete(FILTER_QUERY_PARAM)
  } else {
    url.searchParams.set(FILTER_QUERY_PARAM, filter)
  }
  return `${url.pathname}${url.search}${url.hash}`
}

/**
 * 保存済みのフィルタタブを読み出す。
 * 未保存・不正値・localStorage 不可環境（プライベートモード等）では null を返す。
 */
export function loadSavedFilter(): FilterOption | null {
  try {
    const saved = localStorage.getItem(FILTER_STORAGE_KEY)
    return isFilterOption(saved) ? saved : null
  } catch {
    return null
  }
}

/**
 * フィルタタブを保存する。
 * localStorage 不可環境では握りつぶす（タブ選択自体は呼び出し側で反映済みのため）。
 */
export function saveFilter(filter: FilterOption): void {
  try {
    localStorage.setItem(FILTER_STORAGE_KEY, filter)
  } catch {
    // 永続化できなくても選択自体は反映する
  }
}

const VALID_COMPLETENESS: readonly CompletenessLevel[] = ['all', 'rich', 'poor']

function strOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

function sanitizeAddress(raw: unknown): AddressFilter {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    region: strOrNull(o.region),
    prefectures: stringArray(o.prefectures),
    cities: stringArray(o.cities),
    wards: stringArray(o.wards),
  }
}

function sanitizeFacility(raw: unknown): FacilityFilter {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const min = o.minMachines
  return {
    minMachines: typeof min === 'number' && Number.isFinite(min) && min >= 0 ? min : null,
    hasStreaming: o.hasStreaming === true,
    hasRecording: o.hasRecording === true,
    hasSmoking: o.hasSmoking === true,
    openOnly: o.openOnly === true,
    hasUnlimited: o.hasUnlimited === true,
  }
}

/**
 * 保存済みの統合フィルタを読み出す。フィールド単位で防御的にサニタイズし、
 * 一部が破損していても残りを活かす。壊れた JSON・非オブジェクト・例外環境では null。
 */
export function loadSavedStoreFilter(): StoreFilter | null {
  try {
    const saved = localStorage.getItem(STORE_FILTER_STORAGE_KEY)
    if (saved === null) return null
    const parsed: unknown = JSON.parse(saved)
    if (!parsed || typeof parsed !== 'object') return null
    const o = parsed as Record<string, unknown>
    const completeness = VALID_COMPLETENESS.includes(o.completeness as CompletenessLevel)
      ? (o.completeness as CompletenessLevel)
      : 'all'
    return {
      address: sanitizeAddress(o.address),
      facility: sanitizeFacility(o.facility),
      completeness,
    }
  } catch {
    return null
  }
}

/**
 * 統合フィルタを保存する。localStorage 不可環境では握りつぶす。
 */
export function saveStoreFilter(filter: StoreFilter): void {
  try {
    localStorage.setItem(STORE_FILTER_STORAGE_KEY, JSON.stringify(filter))
  } catch {
    // 永続化できなくてもフィルタ自体は呼び出し側で反映済み
  }
}

/**
 * 統合フィルタ（絞り込み条件）を URL に載せるときのクエリ名（ADR-0010）。
 * 値は画面の表示名そのまま。複数選べる項目は同じキーを繰り返す（`pref=東京都&pref=神奈川県`）。
 * すでに出回ったリンクが効かなくなるため、名前は変えない。
 */
export const STORE_FILTER_QUERY_PARAMS = {
  region: 'region',
  prefectures: 'pref',
  cities: 'city',
  wards: 'ward',
  minMachines: 'min',
  hasStreaming: 'stream',
  hasRecording: 'rec',
  hasSmoking: 'smoke',
  openOnly: 'open',
  hasUnlimited: 'unlimited',
  completeness: 'info',
} as const

const STORE_FILTER_QUERY_KEYS: readonly string[] = Object.values(STORE_FILTER_QUERY_PARAMS)

/** スイッチ類（設備・営業中のみ）のキーと、ON を表す値。 */
const FACILITY_FLAG_PARAMS = [
  ['hasStreaming', STORE_FILTER_QUERY_PARAMS.hasStreaming],
  ['hasRecording', STORE_FILTER_QUERY_PARAMS.hasRecording],
  ['hasSmoking', STORE_FILTER_QUERY_PARAMS.hasSmoking],
  ['openOnly', STORE_FILTER_QUERY_PARAMS.openOnly],
  ['hasUnlimited', STORE_FILTER_QUERY_PARAMS.hasUnlimited],
] as const
const FLAG_ON = '1'

/** 重複を除き、`allowed` に含まれる値だけを残す（並びは URL のまま）。 */
function keepAllowed(values: string[], allowed: readonly string[]): string[] {
  return [...new Set(values)].filter((v) => allowed.includes(v))
}

/**
 * URL から統合フィルタを読み出す。自分のキーが1つも無ければ null（localStorage・既定値へ回す）。
 * 共有リンクは信用せず、項目ごとに検証して不正な値はその項目だけ既定値にする。
 * - 地方は既知の8地方、都道府県は47都道府県（地方があればその地方に属するものだけ）
 * - 市区は都道府県が1つのときだけ、その県に店がある市区だけ（画面と同じ条件）
 * - 区は市区があるときだけ、選んだ市区に属する区だけ
 * - 最低台数は1以上の整数、スイッチは `1` だけ、充実度は `rich` / `poor` だけ
 */
export function parseStoreFilterFromSearch(search: string, index: AddressIndex): StoreFilter | null {
  const params = new URLSearchParams(search)
  if (!STORE_FILTER_QUERY_KEYS.some((key) => params.has(key))) return null
  const q = STORE_FILTER_QUERY_PARAMS

  const regionRaw = params.get(q.region)
  const region = regionRaw !== null && (REGIONS as readonly string[]).includes(regionRaw) ? regionRaw : null
  const prefectures = keepAllowed(
    params.getAll(q.prefectures),
    region ? prefecturesOfRegion(region) : PREFECTURES,
  )
  const singlePrefecture = prefectures.length === 1 ? prefectures[0] : null
  const cities = singlePrefecture
    ? keepAllowed(params.getAll(q.cities), index.prefectureCities.get(singlePrefecture) ?? [])
    : []
  const wards =
    singlePrefecture && cities.length > 0
      ? keepAllowed(
          params.getAll(q.wards),
          cities.flatMap((city) => index.cityWards.get(`${singlePrefecture}|${city}`) ?? []),
        )
      : []

  const minRaw = params.get(q.minMachines)
  const minNum = minRaw !== null && /^[1-9][0-9]*$/.test(minRaw) ? Number(minRaw) : null
  const minMachines = minNum !== null && Number.isSafeInteger(minNum) ? minNum : null

  const infoRaw = params.get(q.completeness)
  const completeness: CompletenessLevel = infoRaw === 'rich' || infoRaw === 'poor' ? infoRaw : 'all'

  const facility: FacilityFilter = {
    minMachines,
    hasStreaming: false,
    hasRecording: false,
    hasSmoking: false,
    openOnly: false,
    hasUnlimited: false,
  }
  for (const [field, key] of FACILITY_FLAG_PARAMS) {
    facility[field] = params.get(key) === FLAG_ON
  }

  return {
    address: { region, prefectures, cities, wards },
    facility,
    completeness,
  }
}

/**
 * 現在の URL に対し、統合フィルタを反映した URL 文字列を組み立てる。
 * 自分のキーをすべて外してから、既定値でない項目だけを決まった順に足す（未絞り込みなら何も付かない）。
 * `?game=` `?store=` や `utm_*` など、他のクエリパラメータとハッシュはそのまま維持する。
 */
export function buildStoreFilterQueryUrl(currentUrl: string, filter: StoreFilter): string {
  const url = new URL(currentUrl)
  const params = url.searchParams
  for (const key of STORE_FILTER_QUERY_KEYS) params.delete(key)

  const q = STORE_FILTER_QUERY_PARAMS
  const { address, facility, completeness } = filter
  if (address.region) params.set(q.region, address.region)
  for (const pref of address.prefectures) params.append(q.prefectures, pref)
  for (const city of address.cities) params.append(q.cities, city)
  for (const ward of address.wards) params.append(q.wards, ward)
  if (facility.minMachines !== null) params.set(q.minMachines, String(facility.minMachines))
  for (const [field, key] of FACILITY_FLAG_PARAMS) {
    if (facility[field]) params.set(key, FLAG_ON)
  }
  if (completeness !== 'all') params.set(q.completeness, completeness)

  return `${url.pathname}${url.search}${url.hash}`
}

/** 開いている店舗の URL クエリ名（共有ボタン・地域ページのリンクと同じ `/?store=<id>`）。 */
export const STORE_QUERY_PARAM = 'store'

/** URL（`?store=`）から店舗 ID を読み出す。未指定・空では null。存在確認は呼び出し側で行う。 */
export function parseStoreIdFromSearch(search: string): string | null {
  const value = new URLSearchParams(search).get(STORE_QUERY_PARAM)
  return value ? value : null
}

/**
 * 現在の URL に対し、開いている店舗を反映した URL 文字列を組み立てる。
 * null で `?store=` を外す。他のクエリパラメータとハッシュはそのまま維持する。
 */
export function buildStoreQueryUrl(currentUrl: string, storeId: string | null): string {
  const url = new URL(currentUrl)
  if (storeId) {
    url.searchParams.set(STORE_QUERY_PARAM, storeId)
  } else {
    url.searchParams.delete(STORE_QUERY_PARAM)
  }
  return `${url.pathname}${url.search}${url.hash}`
}
