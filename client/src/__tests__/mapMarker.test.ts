import { describe, expect, it } from 'vitest'
import { spotMarkerHtml } from '../lib/mapMarker'

const base = {
  fill: '#059669',
  glyph: '1',
  label: '西湖',
}

describe('spotMarkerHtml', () => {
  it('renders the label element but keeps it hidden until hover or focus', () => {
    const html = spotMarkerHtml(base)
    expect(html).toContain('data-label="0"')
    expect(html).toContain('tp-mk-label')
    expect(html).not.toContain('hidden')
  })

  it('marks the label as visible when requested', () => {
    expect(spotMarkerHtml({ ...base, showLabel: true })).toContain(
      'data-label="1"',
    )
  })

  it('omits the label element when there is no name', () => {
    const html = spotMarkerHtml({ ...base, label: null })
    expect(html).not.toContain('tp-mk-label')
  })

  it('escapes user-provided labels', () => {
    const html = spotMarkerHtml({ ...base, label: '<b>西湖</b>' })
    expect(html).toContain('&lt;b&gt;西湖&lt;/b&gt;')
    expect(html).not.toContain('<b>西湖</b>')
  })
})
