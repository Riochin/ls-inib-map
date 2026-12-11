import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { attachModalDialog, isOutsideRect } from '@/hooks/use-modal-dialog'

describe('isOutsideRect', () => {
  const rect = { top: 100, right: 300, bottom: 400, left: 0 }

  it('矩形の内側（境界を含む）なら false', () => {
    expect(isOutsideRect(rect, { clientX: 150, clientY: 200 })).toBe(false)
    expect(isOutsideRect(rect, { clientX: 0, clientY: 100 })).toBe(false)
    expect(isOutsideRect(rect, { clientX: 300, clientY: 400 })).toBe(false)
  })

  it('矩形の外なら true', () => {
    expect(isOutsideRect(rect, { clientX: 150, clientY: 50 })).toBe(true)
    expect(isOutsideRect(rect, { clientX: 301, clientY: 200 })).toBe(true)
    expect(isOutsideRect(rect, { clientX: 150, clientY: 401 })).toBe(true)
  })
})

// テストは node 環境で動く（DOM ライブラリは入れていない）ため、attachModalDialog が
// 使う分だけを持つ最小の dialog と document を用意する。
const fakeDocument: { activeElement: FakeFocusable | null } = { activeElement: null }

class FakeFocusable {
  focus() {
    fakeDocument.activeElement = this
  }
}

type Listener = (e: Event) => void

class FakeDialog extends FakeFocusable {
  open = false
  showModal = vi.fn(() => {
    this.open = true
  })
  private listeners = new Map<string, Set<Listener>>()
  readonly inner = new FakeFocusable()
  getBoundingClientRect() {
    return { top: 100, right: 300, bottom: 400, left: 0 }
  }
  addEventListener(type: string, fn: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(fn)
  }
  removeEventListener(type: string, fn: Listener) {
    this.listeners.get(type)?.delete(fn)
  }
  dispatch(type: string, init: Record<string, unknown> = {}) {
    const e = { type, ...init } as unknown as Event
    for (const fn of this.listeners.get(type) ?? []) fn(e)
  }
  /** ブラウザ側（Escape など）で閉じられたときと同じく、閉じてから close を送る。 */
  close() {
    this.open = false
  }
  closeByBrowser() {
    this.close()
    this.dispatch('close')
  }
  click(target: unknown, clientX: number, clientY: number) {
    this.dispatch('click', { target, clientX, clientY })
  }
}

function setup() {
  const dialog = new FakeDialog()
  const opener = new FakeFocusable()
  opener.focus()
  return { dialog, opener, el: dialog as unknown as HTMLDialogElement }
}

describe('attachModalDialog', () => {
  beforeEach(() => {
    fakeDocument.activeElement = null
    vi.stubGlobal('document', fakeDocument)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('付けると showModal で開く。開いていれば開き直さない', () => {
    const { dialog, el } = setup()
    attachModalDialog(el, () => {})
    expect(dialog.showModal).toHaveBeenCalledTimes(1)
    expect(dialog.open).toBe(true)

    attachModalDialog(el, () => {})
    expect(dialog.showModal).toHaveBeenCalledTimes(1)
  })

  it('Escape などブラウザ側で閉じられたら onClose が呼ばれ、呼ぶ関数は閉じた時点のものになる', () => {
    // useModalDialog は useEffectEvent の関数を () => handleClose() で包んで渡す。
    // 付けたあとに差し替えても、閉じた時点の最新の関数が呼ばれることを確かめる。
    const { dialog, el } = setup()
    const first = vi.fn()
    const second = vi.fn()
    let latest = first
    attachModalDialog(el, () => latest())

    latest = second
    dialog.closeByBrowser()
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('開いている間に届いた close イベント（付け直し前の close の遅れ）は無視する', () => {
    const { dialog, el } = setup()
    const onClose = vi.fn()
    attachModalDialog(el, onClose)
    dialog.dispatch('close')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('背景（dialog 自身の矩形の外）をクリックすると onClose が呼ばれる', () => {
    const { dialog, el } = setup()
    const onClose = vi.fn()
    attachModalDialog(el, onClose)
    dialog.click(dialog, 150, 50)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('中身のクリックや dialog の内側（余白）のクリックでは閉じない', () => {
    const { dialog, el } = setup()
    const onClose = vi.fn()
    attachModalDialog(el, onClose)
    dialog.click(dialog.inner, 150, 50)
    dialog.click(dialog, 150, 200)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('外すと閉じて開く前の要素にフォーカスが戻り、以後のイベントでは onClose を呼ばない', () => {
    const { dialog, el, opener } = setup()
    const onClose = vi.fn()
    const detach = attachModalDialog(el, onClose)
    dialog.inner.focus()

    detach()
    expect(dialog.open).toBe(false)
    expect(fakeDocument.activeElement).toBe(opener)
    dialog.dispatch('close')
    dialog.click(dialog, 150, 50)
    expect(onClose).not.toHaveBeenCalled()
  })
})
