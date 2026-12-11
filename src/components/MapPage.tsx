'use client'

import { useState, useCallback, useMemo } from 'react'
import { APIProvider } from '@vis.gl/react-google-maps'
import { stores, storesMeta } from '@/data/stores'
import { filterStoresAll, filterStoresByKeyword, isStoreFilterActive } from '@/lib/filter'
import { filterStoresByFacility } from '@/lib/facility-filter'
import { filterStoresByCompleteness } from '@/lib/completeness'
import { buildAddressIndex } from '@/lib/address-parser'
import { useGeolocation } from '@/hooks/use-geolocation'
import { MapView } from '@/components/MapView'
import { FilterBar } from '@/components/FilterBar'
import { LocateButton } from '@/components/LocateButton'
import { AddressFilterButton } from '@/components/AddressFilterButton'
import { AddressFilterModal } from '@/components/AddressFilterModal'
import { SearchButton } from '@/components/SearchButton'
import { SearchBar } from '@/components/SearchBar'
import { StoreCount } from '@/components/StoreCount'
import { LastUpdated } from '@/components/LastUpdated'
import { Credit } from '@/components/Credit'
import { Onboarding } from '@/components/Onboarding'
import { PairSchedulePanel } from '@/components/PairSchedulePanel'
import type { FilterOption, StoreFilter, Store } from '@/types/store'
import { EMPTY_STORE_FILTER } from '@/types/store'
import {
  loadSavedFilter,
  saveFilter,
  loadSavedStoreFilter,
  saveStoreFilter,
  parseFilterFromSearch,
  buildFilterQueryUrl,
  parseStoreFilterFromSearch,
  buildStoreFilterQueryUrl,
  parseStoreIdFromSearch,
} from '@/lib/filter-storage'
import { useIsomorphicLayoutEffect } from '@/hooks/use-isomorphic-layout-effect'
import { usePwaLaunchTracking } from '@/hooks/use-pwa-launch-tracking'
import { useKeyboardNavigationTracking } from '@/hooks/use-keyboard-navigation-tracking'
import { trackEvent } from '@/lib/analytics'

/**
 * トップページ本体（地図アプリ・Client Component）。
 *
 * 旧 `app/page.tsx` の中身。`app/page.tsx` は Server Component として
 * {@link SeoContent}（h1・全県リンク）と本コンポーネントを並べるだけの薄い入口にし、
 * SEO 本文をサーバー側で静的に出しつつ地図はクライアントで動かす。
 */
export function MapPage() {
  const [activeFilter, setActiveFilter] = useState<FilterOption>('all')
  const [storeFilter, setStoreFilter] = useState<StoreFilter>(EMPTY_STORE_FILTER)
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [focusStore, setFocusStore] = useState<Store | null>(null)
  const { location, isLocating, error, locate } = useGeolocation()

  usePwaLaunchTracking()
  useKeyboardNavigationTracking()

  const addressIndex = useMemo(() => buildAddressIndex(stores), [])

  // 見ている状態（ゲームタブ・絞り込み条件・開く店）を、表示前に一度だけ復元する（ADR-0010）。
  // - なぜ effect か: トップは静的生成なので、初回ハイドレーションは SSR と同じ既定値で一致させ、
  //   描画前に走る useLayoutEffect で差し替える。こうすると既定値の画面が一瞬見える（FOUC）ことがない。
  // - 優先順位: URL（共有リンク・ブックマーク）→ localStorage（前回の選択）→ 既定値。
  //   絞り込み条件は URL に1つでもあれば前回の条件を混ぜず、不正値は項目単位で捨てる。
  //   `?store=` の存在しない ID は開かない（開閉の URL への書き戻しは MapView が行う）。
  // - 3つは互いに独立しているので、1つが見つからなくても他の復元は続ける（早期 return しない）。
  useIsomorphicLayoutEffect(() => {
    const search = window.location.search

    const game = parseFilterFromSearch(search) ?? loadSavedFilter()
    if (game) setActiveFilter(game)

    const filter = parseStoreFilterFromSearch(search, addressIndex) ?? loadSavedStoreFilter()
    if (filter) setStoreFilter(filter)

    const storeId = parseStoreIdFromSearch(search)
    const found = storeId ? stores.find((s) => s.id === storeId) : undefined
    if (found) setFocusStore(found)
  }, [addressIndex])

  const handleFilterChange = useCallback((filter: FilterOption) => {
    setActiveFilter(filter)
    saveFilter(filter)
    // タブ切替を URL に反映する（共有・ブックマーク用）。履歴は積まない
    // （pushState だと「戻る」で他の操作と混ざり挙動が読みにくくなるため）。
    window.history.replaceState(null, '', buildFilterQueryUrl(window.location.href, filter))
    trackEvent('filter_title', { filter })
  }, [])

  const handleApplyStoreFilter = useCallback((filter: StoreFilter) => {
    setStoreFilter(filter)
    saveStoreFilter(filter)
    // 絞り込み条件を URL に反映する（共有・ブックマーク用）。タブと同じく履歴は積まない。
    window.history.replaceState(null, '', buildStoreFilterQueryUrl(window.location.href, filter))
  }, [])

  // モーダル内のリアルタイム件数。適用前のドラフト条件を本番と同じパイプラインで数える
  // （ゲームタブ・キーワードも込み）。
  const previewCount = useCallback(
    (draft: StoreFilter, game: FilterOption) => {
      const byAddress = filterStoresAll(stores, game, draft.address, addressIndex)
      const byFacility = filterStoresByFacility(byAddress, draft.facility, game)
      const byCompleteness = filterStoresByCompleteness(byFacility, draft.completeness)
      return filterStoresByKeyword(byCompleteness, searchQuery).length
    },
    [addressIndex, searchQuery],
  )

  const filteredStores = useMemo(() => {
    const byAddress = filterStoresAll(stores, activeFilter, storeFilter.address, addressIndex)
    const byFacility = filterStoresByFacility(byAddress, storeFilter.facility, activeFilter)
    const byCompleteness = filterStoresByCompleteness(byFacility, storeFilter.completeness)
    return filterStoresByKeyword(byCompleteness, searchQuery)
  }, [activeFilter, storeFilter, addressIndex, searchQuery])

  const isStoreFilterOn = isStoreFilterActive(storeFilter)

  const isFiltered =
    activeFilter !== 'all' || isStoreFilterOn || searchQuery.trim() !== ''

  const handleSearchSelect = useCallback((store: Store) => {
    setFocusStore(store)
    setIsSearchOpen(false)
    setSearchQuery('')
    trackEvent('select_search_result', { store_id: store.id })
  }, [])

  const handleMapClick = useCallback(() => {
    setIsSearchOpen(false)
  }, [])

  return (
    <APIProvider apiKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ''}>
      <div className="relative w-full h-dvh">
        <FilterBar activeFilter={activeFilter} onFilterChange={handleFilterChange} />
        {/* 件数・最終更新日時＋（ラスサバ時）ペア戦案内を左上に縦に集約。フィルタバー(中央)・
            検索(右上)と段をずらし、メタ欠落時は更新日時を省略。ペア戦案内は件数カードの下に
            重ならず並べ、同じ見た目・サイズで統一する */}
        <div className="absolute top-20 left-4 z-10 flex flex-col gap-2 items-start">
          <div className="flex flex-col gap-0.5 bg-white/85 backdrop-blur-sm rounded-xl px-3 py-1.5 shadow">
            <StoreCount
              total={stores.length}
              filtered={filteredStores.length}
              isFiltered={isFiltered}
            />
            <LastUpdated lastUpdated={storesMeta?.lastUpdated} />
          </div>
          {/* ラスサバ選択中のみ、今日のペア戦/ソロ戦を折りたたみチップで表示（タップで日程展開） */}
          {activeFilter === 'jojo-ls' && <PairSchedulePanel />}
        </div>
        <SearchButton
          isActive={isSearchOpen}
          onToggle={() => setIsSearchOpen((prev) => !prev)}
        />
        {isSearchOpen && (
          <SearchBar
            query={searchQuery}
            onChange={setSearchQuery}
            onSelect={handleSearchSelect}
            results={filteredStores}
            onClose={() => { setIsSearchOpen(false); setSearchQuery('') }}
          />
        )}
        <AddressFilterButton
          isActive={isStoreFilterOn}
          onOpen={() => setIsAddressModalOpen(true)}
        />
        <MapView
          stores={filteredStores}
          userLocation={location}
          focusStore={focusStore}
          onFocusConsumed={() => setFocusStore(null)}
          onMapClick={handleMapClick}
        />
        <LocateButton isLocating={isLocating} error={error} onLocate={locate} />
        <Credit source={storesMeta?.source} />
        <Onboarding />
        {isAddressModalOpen && (
          <AddressFilterModal
            index={addressIndex}
            filter={storeFilter}
            gameFilter={activeFilter}
            onApply={handleApplyStoreFilter}
            onGameFilterChange={handleFilterChange}
            onClose={() => setIsAddressModalOpen(false)}
            previewCount={previewCount}
          />
        )}
      </div>
    </APIProvider>
  )
}
