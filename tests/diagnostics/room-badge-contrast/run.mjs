// Counts and button labels must stay readable inside the meeting controls.
// Renders the real global + room CSS in a real browser; no app server or secrets needed.
// Usage (repo root): node tests/diagnostics/room-badge-contrast/run.mjs
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const fromRepo = (path) => fileURLToPath(new URL(`../../../${path}`, import.meta.url))
const require = createRequire(fromRepo('services/meet-recorder/package.json'))
const { chromium } = require('playwright-core')

// foundation.css carries element rules (such as `footer span`) that reach into the controls.
const css = ['styles/foundation.css', 'room/room.css', 'room/room-alerts.css']
  .map((file) => readFileSync(fromRepo(`frontend/src/${file}`), 'utf8')).join('\n')

// Mirrors RoomCountBadge inside RoomControlsBar and the "More" sheet.
const badge = (tone) => `<span class="room-count-badge is-${tone}"><span aria-hidden="true">3</span><span class="room-sr-only"> x</span></span>`
const both = badge('chat') + badge('waiting') + badge('hand')
const html = `<!doctype html><meta charset="utf-8"><style>:root{--accent:#71d5c0}body{margin:0}${css}</style>
<div class="room-shell"><footer class="room-controls">
<button class="room-ctrl-btn primary-button"><span data-label>x</span></button>
<button class="room-ctrl-btn secondary-button">${both}<span class="room-more-badges room-mobile-only">${both}</span></button></footer></div>
<div class="room-more-sheet"><button>${both}</button></div>`

function measure() {
  const luminance = (value) => {
    const [r, g, b] = value.match(/\d+/g).slice(0, 3).map(Number)
      .map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  return [...document.querySelectorAll('.room-count-badge')].filter((el) => el.offsetParent !== null).map((el) => {
    const text = el.querySelector('[aria-hidden]')
    const [light, dark] = [getComputedStyle(text).color, getComputedStyle(el).backgroundColor].map(luminance).sort((a, b) => b - a)
    return {
      where: el.closest('footer') ? 'controls' : 'sheet',
      tone: ['chat', 'waiting', 'hand'].find((name) => el.classList.contains(`is-${name}`)),
      ratio: Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100,
      width: Math.round(el.getBoundingClientRect().width),
    }
  })
}

function measureLabel() {
  const luminance = (value) => {
    const [r, g, b] = value.match(/\d+/g).slice(0, 3).map(Number)
      .map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const label = document.querySelector('[data-label]')
  const [light, dark] = [getComputedStyle(label).color, getComputedStyle(label.parentElement).backgroundColor]
    .map(luminance).sort((a, b) => b - a)
  return Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100
}

const browser = await chromium.launch({ channel: process.env.PROBE_CHANNEL || 'chromium' })
let failed = 0
try {
  const page = await browser.newPage()
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 720 })
    await page.setContent(html)
    const label = await page.evaluate(measureLabel)
    if (label < 4.5) failed += 1
    console.log(`${label < 4.5 ? 'FAIL' : 'PASS'} ${width}px active button label ratio ${label}`)
    for (const result of await page.evaluate(measure)) {
      // WCAG AA for small text, and a single digit keeps the badge compact.
      const ok = result.ratio >= 4.5 && result.width <= 24
      if (!ok) failed += 1
      console.log(`${ok ? 'PASS' : 'FAIL'} ${width}px ${JSON.stringify(result)}`)
    }
  }
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
