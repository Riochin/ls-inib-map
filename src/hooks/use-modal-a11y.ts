'use client'

import { useCallback, useEffectEvent, type RefCallback } from 'react'

export interface UseModalA11yOptions {
  /** Escape 押下時に呼ぶ（モーダルを閉じる）。 */
  onClose: () => void
}

/** Escape キー押下かどうかの判定（テスト用に分離した純関数）。 */
export function isEscapeKey(e: Pick<KeyboardEvent, 'key'>): boolean {
  return e.key === 'Escape'
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]'

/**
 * ダイアログ要素に、初期フォーカスの移動・Tab キーのフォーカストラップ・
 * Escape キーでの onClose 呼び出しを付ける。戻り値の関数で外し、開く前に
 * フォーカスがあった要素へフォーカスを戻す。React に依存しないのでテストから直接呼べる。
 */
export function attachModalA11y(dialog: HTMLElement, onClose: () => void): () => void {
  const previouslyFocused = document.activeElement as HTMLElement | null
  const focusable = () =>
    Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => el.tabIndex !== -1)
  ;(focusable()[0] ?? dialog).focus()

  function handleKeydown(e: KeyboardEvent) {
    if (isEscapeKey(e)) {
      onClose()
      return
    }
    if (e.key !== 'Tab') return
    const els = focusable()
    if (els.length === 0) return
    const first = els[0]
    const last = els[els.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  dialog.addEventListener('keydown', handleKeydown)
  return () => {
    dialog.removeEventListener('keydown', handleKeydown)
    previouslyFocused?.focus?.()
  }
}

/**
 * モーダル/ダイアログ共通のふるまい（マウント時の初期フォーカス移動・Tabキーの
 * フォーカストラップ・Escapeキーでの onClose 呼び出し・閉じたときのフォーカス復帰）を
 * 付与するフック。role="dialog" / aria-modal / aria-labelledby 等のJSX属性は各
 * コンポーネント側の記述のまま残し、このフックは書き換えない。戻り値の ref
 * コールバックをダイアログ要素の `ref` にそのまま渡すだけで導入できる。ダイアログ
 * 要素には `tabIndex={-1}` を付けておくと、内部にフォーカス可能要素が無い場合の
 * フォールバック先になる。
 *
 * ref コールバックは依存なしの useCallback で作るので、ダイアログ要素がある間は
 * 付け直さない（付け直すとフォーカスが最初の要素へ戻ってしまう）。onClose は
 * 描画のたびに変わってよく、Escape を押した時点の最新のものを useEffectEvent 経由で呼ぶ。
 */
export function useModalA11y<T extends HTMLElement = HTMLDivElement>({
  onClose,
}: UseModalA11yOptions): RefCallback<T> {
  const handleClose = useEffectEvent(onClose)

  // ref コールバック（cleanup つき）は lint 上 Effect と見なされないため、次の2ルールを抑止する。
  // - preserve-manual-memoization: handleClose を依存に入れると描画のたびに付け直してしまうので、依存は空のままにする
  // - rules-of-hooks: handleClose を呼ぶのは keydown ハンドラの中だけで、描画中には呼ばない
  /* eslint-disable react-hooks/preserve-manual-memoization -- 上記理由（oxlint は依存配列の行で報告するため、行単位ではなく範囲で抑止する） */
  return useCallback((dialog: T | null) => {
    if (!dialog) return
    // eslint-disable-next-line react-hooks/rules-of-hooks -- 上記理由
    return attachModalA11y(dialog, () => handleClose())
  }, [])
  /* eslint-enable react-hooks/preserve-manual-memoization */
}
