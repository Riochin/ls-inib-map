'use client'

import type { Store } from '@/types/store'
import { StoreDetailPanel } from './StoreDetailPanel'
import { useModalDialog } from '@/hooks/use-modal-dialog'

interface StoreDetailModalProps {
  store: Store
  onClose: () => void
  onOpenInfoForm: () => void
}

/**
 * 店舗詳細モーダル。
 * - モバイル（md: 未満）: 画面下部から展開するボトムシート
 * - PC（md: 以上）: 画面中央のモーダル
 * - 背景クリック・Escape で閉じる（useModalDialog）
 */
export function StoreDetailModal({ store, onClose, onOpenInfoForm }: StoreDetailModalProps) {
  const dialogRef = useModalDialog({ onClose })
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="store-detail-title"
      className="mt-auto w-full max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-white shadow-xl backdrop:bg-black/40 md:m-auto md:max-h-[90dvh] md:max-w-lg md:rounded-2xl"
    >
      <StoreDetailPanel store={store} onOpenInfoForm={onOpenInfoForm} onClose={onClose} />
    </dialog>
  )
}
