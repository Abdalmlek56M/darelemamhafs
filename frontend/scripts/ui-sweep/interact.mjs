// Click/keyboard pass for one route: every control is enumerated and activated on a fresh page when the previous click left it.
const KNOWN = new Set(['/', '/home', '/login', '/portal', '/teacher', '/supervisor', '/management', '/room', '/offline.html'])
const CONTROLS = 'a[href], button, [role=tab], [role=menuitem], summary, input:not([type=hidden]), select, textarea'
const MAX = 45

export async function interact(openFresh, base) {
  let { ctx, page } = await openFresh()
  const startUrl = page.url()
  const rows = []
  const describe = () => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((el, i) => {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el)
    const visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
    return { i, tag: el.tagName.toLowerCase(), type: el.getAttribute('type') || '', text: (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 40), href: el.getAttribute('href'), disabled: el.disabled || el.getAttribute('aria-disabled') === 'true', visible, sig: el.tagName + '|' + (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30) + '|' + (el.getAttribute('href') || '') }
  }), CONTROLS)
  const all = (await describe()).filter((c) => c.visible)
  const seen = new Set(); const items = []
  for (const c of all) { if (seen.has(c.sig)) continue; seen.add(c.sig); items.push(c) }
  const total = items.length
  const popups = []; ctx.on('page', (p) => { popups.push(p.url()); void p.close().catch(() => {}) })
  let reqCount = 0; page.on('request', () => { reqCount += 1 })

  for (const c of items.slice(0, MAX)) {
    const row = { kind: c.tag === 'a' ? 'link' : ['input', 'select', 'textarea'].includes(c.tag) ? 'field' : 'button', text: c.text || `(${c.tag})`, outcome: '' }
    if (c.disabled) { row.outcome = 'disabled'; rows.push(row); continue }
    if (row.kind === 'link') {
      const h = c.href ?? ''
      if (h === '' || h === '#' || h.startsWith('javascript:')) row.outcome = 'DEAD (empty href)'
      else if (h.startsWith('#')) row.outcome = (await page.$(h.replace(/^#/, '#') )) ? 'anchor ok' : 'DEAD (anchor target missing)'
      else if (/^(mailto|tel):/.test(h)) row.outcome = 'contact link'
      else if (/^https?:/.test(h) && !h.startsWith(base)) row.outcome = 'external'
      else { const p = new URL(h, base).pathname.replace(/\/$/, '') || '/'; row.outcome = KNOWN.has(p) || /^\/(room|assets|icons|fonts)\//.test(p) ? 'internal ok' : 'DEAD? unknown path ' + p }
      rows.push(row); continue
    }
    try {
      const fresh = (await page.evaluate(() => 1).catch(() => 0)) === 1
      if (!fresh || page.url() !== startUrl) { await ctx.close().catch(() => {}); ({ ctx, page } = await openFresh()); ctx.on('page', (p) => { void p.close().catch(() => {}) }) }
      const handles = await page.$$(CONTROLS)
      let el = null
      for (const h of handles) { const sig = await h.evaluate((e) => e.tagName + '|' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30) + '|' + (e.getAttribute('href') || '')); if (sig === c.sig) { el = h; break } }
      if (!el) { row.outcome = 'not found again (state changed)'; rows.push(row); continue }
      if (row.kind === 'field') {
        if (['checkbox', 'radio'].includes(c.type)) { await el.click({ timeout: 1500, force: true }); row.outcome = 'toggled' }
        else if (['file', 'range', 'color'].includes(c.type)) row.outcome = 'skipped (' + c.type + ')'
        else { await el.fill(c.tag === 'select' ? '' : 'اختبار', { timeout: 1500 }).catch(async () => { if (c.tag === 'select') await el.selectOption({ index: 0 }) }); row.outcome = 'editable' }
        rows.push(row); continue
      }
      const before = await page.evaluate(() => ({ len: document.body.innerHTML.length, dialogs: document.querySelectorAll('[role=dialog], .modal, [aria-modal=true]').length, url: location.href, focus: document.activeElement?.tagName }))
      const r0 = reqCount
      await el.click({ timeout: 2000 })
      await page.waitForTimeout(350)
      const after = await page.evaluate(() => ({ len: document.body.innerHTML.length, dialogs: document.querySelectorAll('[role=dialog], .modal, [aria-modal=true]').length, url: location.href }))
      if (after.dialogs > before.dialogs) row.outcome = 'opens dialog'
      else if (after.url !== before.url) row.outcome = 'navigates'
      else if (Math.abs(after.len - before.len) > 0) row.outcome = 'changes page'
      else if (reqCount > r0) row.outcome = 'sends request'
      else row.outcome = 'NO VISIBLE EFFECT'
      if (after.dialogs > before.dialogs) await page.keyboard.press('Escape')
    } catch (e) { row.outcome = 'click failed: ' + String(e.message).split('\n')[0].slice(0, 60) }
    rows.push(row)
  }
  // Keyboard: Tab through the page and check that every stop shows a visible focus indicator.
  await ctx.close().catch(() => {})
  ;({ ctx, page } = await openFresh())
  const stops = []
  for (let k = 0; k < 25; k += 1) {
    await page.keyboard.press('Tab')
    stops.push(await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none'); return { text: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30), ring: Boolean(ring) } }))
  }
  await ctx.close().catch(() => {})
  const real = stops.filter(Boolean)
  return {
    total, tested: Math.min(total, MAX), rows,
    dead: rows.filter((r) => /DEAD|NO VISIBLE|failed/.test(r.outcome)),
    popups,
    focusStops: real.length, focusMissing: real.filter((s) => !s.ring).map((s) => s.text).slice(0, 6),
  }
}
