'use client'

import { useCallback, useEffectEvent, type RefCallback } from 'react'

export interface UseModalDialogOptions {
  /** Escape や背景クリックで閉じられたときに呼ぶ（モーダルを外す）。 */
  onClose: () => void
}

/** クリック位置が要素の矩形の外かどうか（テスト用に分離した純関数）。 */
export function isOutsideRect(
  rect: Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>,
  point: Pick<MouseEvent, 'clientX' | 'clientY'>,
): boolean {
  return (
    point.clientX < rect.left || point.clientX > rect.right || point.clientY < rect.top || point.clientY > rect.bottom
  )
}

/**
 * `<dialog>` を `showModal()` で開き、閉じられたら onClose を呼ぶ。フォーカストラップ・
 * 背景の inert 化・Escape で閉じる・重なり順はブラウザに任せる（ADR-0013）。
 * 自前で持つのは次の2つだけ:
 * - 背景クリック（`::backdrop` のクリックは dialog 自身に届くので、矩形の外なら閉じる）。
 *   標準の `closedby="any"` は Safari 未対応のため使わない
 * - 外すときのフォーカス復帰（React が要素を外す場合に備え、開く前の要素へ戻す）
 * 戻り値の関数で外す。React に依存しないのでテストから直接呼べる。
 */
export function attachModalDialog(dialog: HTMLDialogElement, onClose: () => void): () => void {
  const previouslyFocused = document.activeElement as HTMLElement | null
  if (!dialog.open) dialog.showModal()

  function handleClose() {
    // StrictMode の付け直しでは、外すときの close() による close イベントが
    // 開き直した後に届く。開いているなら取り違えなので無視する。
    if (dialog.open) return
    onClose()
  }

  function handleClick(e: MouseEvent) {
    if (e.target !== dialog) return
    if (isOutsideRect(dialog.getBoundingClientRect(), e)) onClose()
  }

  dialog.addEventListener('close', handleClose)
  dialog.addEventListener('click', handleClick)
  return () => {
    dialog.removeEventListener('close', handleClose)
    dialog.removeEventListener('click', handleClick)
    if (dialog.open) dialog.close()
    previouslyFocused?.focus?.()
  }
}

/**
 * モーダル共通のふるまいを `<dialog>` に付けるフック。戻り値の ref コールバックを
 * `<dialog>` の `ref` にそのまま渡す。aria-labelledby 等の属性は各コンポーネントに書く。
 *
 * ref コールバックは依存なしの useCallback で作るので、要素がある間は付け直さない
 * （付け直すと showModal の初期フォーカスがやり直しになる）。onClose は描画のたびに
 * 変わってよく、閉じられた時点の最新のものを useEffectEvent 経由で呼ぶ。
 */
export function useModalDialog(options: UseModalDialogOptions): RefCallback<HTMLDialogElement> {
  const handleClose = useEffectEvent(options.onClose)

  // ref コールバック（cleanup つき）は lint 上 Effect と見なされないため、次の2ルールを抑止する。
  // - preserve-manual-memoization: handleClose を依存に入れると描画のたびに付け直してしまうので、依存は空のままにする
  // - rules-of-hooks: handleClose を呼ぶのはイベントハンドラの中だけで、描画中には呼ばない
  /* eslint-disable react-hooks/preserve-manual-memoization -- 上記理由（oxlint は依存配列の行で報告するため、行単位ではなく範囲で抑止する） */
  return useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog) return
    // eslint-disable-next-line react-hooks/rules-of-hooks -- 上記理由
    return attachModalDialog(dialog, () => handleClose())
  }, [])
  /* eslint-enable react-hooks/preserve-manual-memoization */
}
