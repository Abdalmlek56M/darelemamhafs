// The room behaves like an app: no selection or tap flash, selectable chat text, reduced motion.
// Renders the real global + room CSS in a real browser; no app server or secrets needed.
// Usage (repo root): node tests/diagnostics/room-app-feel/run.mjs
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const fromRepo = (path) => fileURLToPath(new URL(`../../../${path}`, import.meta.url))
const require = createRequire(fromRepo('services/meet-recorder/package.json'))
const { chromium } = require('playwright-core')

const css = ['styles/foundation.css', 'room/room.css', 'room/room-alerts.css', 'room/room-app.css']
  .map((file) => readFileSync(fromRepo(`frontend/src/${file}`), 'utf8')).join('\n')

const html = `<!doctype html><meta charset="utf-8"><style>${css}</style>
<div class="room-shell"><span id="label">x</span><button id="button">x</button>
<div class="room-chat-item"><p id="message">x</p></div><input id="input">
<aside class="room-side-panel" id="panel"></aside></div>`

function measure() {
  const style = (id) => getComputedStyle(document.getElementById(id))
  return {
    label: style('label').userSelect,
    button: style('button').userSelect,
    message: style('message').userSelect,
    input: style('input').userSelect,
    tap: getComputedStyle(document.querySelector('.room-shell')).webkitTapHighlightColor,
    animation: style('panel').animationName,
  }
}

const browser = await chromium.launch({ channel: process.env.PROBE_CHANNEL || 'chromium' })
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`)
}
try {
  const page = await browser.newPage()
  for (const motion of ['no-preference', 'reduce']) {
    await page.emulateMedia({ reducedMotion: motion })
    await page.setContent(html)
    const result = await page.evaluate(measure)
    check(`${motion} controls not selectable`, result.label === 'none' && result.button === 'none', JSON.stringify(result))
    check(`${motion} chat and inputs selectable`, result.message === 'text' && result.input === 'text', '')
    check(`${motion} no tap highlight`, result.tap === 'rgba(0, 0, 0, 0)', result.tap)
    check(`${motion} panel animation`, motion === 'reduce' ? result.animation === 'none' : result.animation === 'room-rise', result.animation)
  }
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
