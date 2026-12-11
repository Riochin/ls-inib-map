import { describe, it, expect, afterEach, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { FeedbackForm } from '@/components/FeedbackForm'

const noop = () => {}

describe('FeedbackForm — アクセシビリティ', () => {
  it('dialog として意味付けされ、見出しに紐づく', () => {
    const html = renderToStaticMarkup(<FeedbackForm onClose={noop} />)
    const dialog = html.match(/<div[^>]*role="dialog"[^>]*>/)
    expect(dialog?.[0]).toContain('aria-modal="true"')
    expect(dialog?.[0]).toContain('aria-labelledby="feedback-form-title"')
    expect(html).toContain('id="feedback-form-title"')
  })
})

describe('FeedbackForm — 送信の待ち時間', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function stubSubmissions(timestamps: number[]) {
    const store = new Map<string, string>([['report-timestamps', JSON.stringify(timestamps)]])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    })
  }

  function submitButton(html: string): string | undefined {
    return html.match(/<button[^>]*type="submit"[^>]*>/)?.[0]
  }

  it('送信記録が上限のとき、最初の描画から待ち時間が出て送信できない', () => {
    // 10分以内の送信が上限（10件）。最も古いものは2分前なので、空くのは約8分後
    const now = Date.now()
    stubSubmissions(Array.from({ length: 10 }, (_, i) => now - 2 * 60 * 1000 + i * 1000))

    const html = renderToStaticMarkup(<FeedbackForm onClose={noop} />)
    // 待ち時間の表示は、送信ボタンを止める条件（isCoolingDown）と同じ値から出ている。
    // 入力が空でもボタンは止まるので、ボタンの disabled だけでは待ち時間の効きを確かめられない
    expect(html).toMatch(/<p[^>]*role="status"[^>]*>[^<]*約8分後に再送信可/)
    expect(submitButton(html)).toContain('disabled=""')
  })

  it('送信記録が上限未満なら待ち時間は出ない', () => {
    stubSubmissions([Date.now() - 60 * 1000])

    const html = renderToStaticMarkup(<FeedbackForm onClose={noop} />)
    expect(html).not.toContain('再送信可')
  })
})
