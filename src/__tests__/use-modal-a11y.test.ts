import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { attachModalA11y, isEscapeKey } from '@/hooks/use-modal-a11y'

describe('isEscapeKey', () => {
  it('Escape キーなら true', () => {
    expect(isEscapeKey({ key: 'Escape' })).toBe(true)
  })

  it('Escape 以外のキーなら false', () => {
    expect(isEscapeKey({ key: 'Tab' })).toBe(false)
    expect(isEscapeKey({ key: 'Enter' })).toBe(false)
  })
})

// テストは node 環境で動く（DOM ライブラリは入れていない）ため、attachModalA11y が
// 使う分だけを持つ最小の要素と document を用意する。
const fakeDocument: { activeElement: FakeElement | null } = { activeElement: null }

class FakeElement {
  tabIndex = 0
  private listeners = new Set<(e: KeyboardEvent) => void>()
  constructor(
    readonly name: string,
    private children: FakeElement[] = [],
  ) {}
  focus() {
    fakeDocument.activeElement = this
  }
  querySelectorAll() {
    return this.children
  }
  addEventListener(_type: 'keydown', fn: (e: KeyboardEvent) => void) {
    this.listeners.add(fn)
  }
  removeEventListener(_type: 'keydown', fn: (e: KeyboardEvent) => void) {
    this.listeners.delete(fn)
  }
  /** keydown を送り、preventDefault されたかを返す。 */
  press(key: string, shiftKey = false): boolean {
    let prevented = false
    const e = { key, shiftKey, preventDefault: () => (prevented = true) } as unknown as KeyboardEvent
    for (const fn of this.listeners) fn(e)
    return prevented
  }
}

function setup(childNames: string[] = ['first', 'middle', 'last']) {
  const children = childNames.map((n) => new FakeElement(n))
  const dialog = new FakeElement('dialog', children)
  const opener = new FakeElement('opener')
  opener.focus()
  return { dialog, children, opener, el: dialog as unknown as HTMLElement }
}

describe('attachModalA11y', () => {
  beforeEach(() => {
    fakeDocument.activeElement = null
    vi.stubGlobal('document', fakeDocument)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('開くと最初の操作できる要素にフォーカスが入る', () => {
    const { el, children } = setup()
    attachModalA11y(el, () => {})
    expect(fakeDocument.activeElement).toBe(children[0])
  })

  it('tabIndex=-1 の要素は飛ばし、操作できる要素が無ければダイアログ自体にフォーカスする', () => {
    const { el, children } = setup(['skipped', 'target'])
    children[0].tabIndex = -1
    attachModalA11y(el, () => {})
    expect(fakeDocument.activeElement).toBe(children[1])

    const empty = setup([])
    attachModalA11y(empty.el, () => {})
    expect(fakeDocument.activeElement).toBe(empty.dialog)
  })

  it('Tab は最後の要素から最初へ、Shift+Tab は最初の要素から最後へ循環する', () => {
    const { dialog, el, children } = setup()
    attachModalA11y(el, () => {})

    children[2].focus()
    expect(dialog.press('Tab')).toBe(true)
    expect(fakeDocument.activeElement).toBe(children[0])

    expect(dialog.press('Tab', true)).toBe(true)
    expect(fakeDocument.activeElement).toBe(children[2])

    // 途中の要素ではブラウザ既定の移動に任せる
    children[1].focus()
    expect(dialog.press('Tab')).toBe(false)
    expect(dialog.press('Tab', true)).toBe(false)
    expect(fakeDocument.activeElement).toBe(children[1])
  })

  it('Esc で onClose が呼ばれ、呼ぶ関数は押した時点のものになる', () => {
    // useModalA11y は useEffectEvent の関数を () => handleClose() で包んで渡す。
    // 付けたあとに差し替えても、押した時点の最新の関数が呼ばれることを確かめる。
    const { dialog, el } = setup()
    const first = vi.fn()
    const second = vi.fn()
    let latest = first
    attachModalA11y(el, () => latest())

    dialog.press('Escape')
    expect(first).toHaveBeenCalledTimes(1)

    latest = second
    dialog.press('Escape')
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('閉じると開く前の要素にフォーカスが戻り、キー操作を受け付けなくなる', () => {
    const { dialog, el, opener } = setup()
    const onClose = vi.fn()
    const detach = attachModalA11y(el, onClose)
    expect(fakeDocument.activeElement).not.toBe(opener)

    detach()
    expect(fakeDocument.activeElement).toBe(opener)
    dialog.press('Escape')
    expect(onClose).not.toHaveBeenCalled()
  })
})
