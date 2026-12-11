// Runs inside the page. Returns plain numbers/samples; never mutates the page.
export function measure() {
  const vw = window.innerWidth
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[aria-hidden="true"]') && !el.closest('.sr-only') }
  const label = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.getAttribute('placeholder') || el.tagName.toLowerCase()).replace(/\s+/g, ' ').trim().slice(0, 40)
  const out = { overflowX: 0, overflowSamples: [], small: 0, smallSamples: [], unlabeled: 0, unlabeledSamples: [], clipped: 0, clippedSamples: [], lowContrast: 0, contrastSamples: [], smallText: 0 }
  out.overflowX = Math.max(0, document.documentElement.scrollWidth - vw)
  // Elements whose box leaves the viewport sideways (hidden scrollers excluded).
  for (const el of document.body.querySelectorAll('*')) {
    if (out.overflowSamples.length >= 4) break
    if (!vis(el)) continue
    const r = el.getBoundingClientRect()
    if ((r.right > vw + 1 || r.left < -1) && !el.closest('[data-sweep-ignore], .sr-only')) {
      let scroller = false
      for (let a = el.parentElement; a; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') { scroller = true; break } }
      if (!scroller) out.overflowSamples.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`)
    }
  }
  const controls = document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab]')
  for (const el of controls) {
    if (!vis(el)) continue
    const r = el.getBoundingClientRect()
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline'
    const isCheck = el.matches('input[type=checkbox], input[type=radio]') && el.closest('label')
    if (!inline && !isCheck && (r.width < 43.5 || r.height < 43.5)) { out.small += 1; if (out.smallSamples.length < 6) out.smallSamples.push(`${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`) }
    const labelled = (el.labels && el.labels.length > 0) || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || (el.textContent || '').trim() || el.querySelector('img[alt]:not([alt=""])')
    if (!labelled) { out.unlabeled += 1; if (out.unlabeledSamples.length < 5) out.unlabeledSamples.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`) }
  }
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(',').map(Number); return { r, g, b, a } }
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const bgOf = (el) => {
    let layers = []
    for (let a = el; a; a = a.parentElement) {
      const cs = getComputedStyle(a)
      if (cs.backgroundImage !== 'none') return null // gradients/images: not judged
      const c = parse(cs.backgroundColor)
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break }
    }
    let base = { r: 255, g: 255, b: 255 }
    for (const c of layers.reverse()) base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) }
    return base
  }
  let scanned = 0
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n && scanned < 900; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue
    const el = n.parentElement
    if (!el || !vis(el) || el.closest('script, style, [data-sweep-ignore]')) continue
    scanned += 1
    const cs = getComputedStyle(el)
    const fs = parseFloat(cs.fontSize)
    if (fs < 12) out.smallText += 1
    if (el.scrollWidth > el.clientWidth + 1 && !['visible'].includes(cs.overflowX) && cs.textOverflow !== 'ellipsis' && el.clientWidth > 0 && !['auto', 'scroll'].includes(cs.overflowX)) { out.clipped += 1; if (out.clippedSamples.length < 4) out.clippedSamples.push(label(el)) }
    const fg = parse(cs.color); const bg = bgOf(el)
    if (!fg || !bg || (cs.opacity !== '1')) continue
    const fgc = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) }
    const l1 = lum(fgc), l2 = lum(bg)
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
    const large = fs >= 24 || (fs >= 18.66 && Number(cs.fontWeight) >= 700)
    if (ratio < (large ? 3 : 4.5)) { out.lowContrast += 1; if (out.contrastSamples.length < 5) out.contrastSamples.push(`${label(el)} ${ratio.toFixed(1)}`) }
  }
  out.crashed = /تعذر عرض هذه الصفحة|حدث خطأ غير متوقع/.test(document.body.innerText)
  out.hasError = /تعذر|خطأ|حاول تاني|حاول مرة|مشكلة/.test(document.body.innerText)
  out.bodyLength = document.body.innerText.length
  out.lang = document.documentElement.lang; out.dir = document.documentElement.dir || document.body.dir || (document.querySelector('[dir]')?.getAttribute('dir') ?? '')
  return out
}
