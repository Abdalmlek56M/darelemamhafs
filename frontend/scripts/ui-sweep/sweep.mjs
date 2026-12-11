// Repeatable UI sweep. Needs the dev server:  npx vite --port 5199 --host 127.0.0.1   then:
//   node scripts/ui-sweep/sweep.mjs [--pass layout,interact,states] [--widths 320,375,768,1024,1440] [--roles admin,teacher] [--shots]
// Writes frontend/.ui-sweep/results.json (and screenshots) and docs/ui-sweep-report.md. Mock API + test accounts only.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { respond, ROLES } from './fixtures.mjs'
import { measure } from './metrics.mjs'
import { interact } from './interact.mjs'
import { writeReport } from './report.mjs'

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > -1 ? process.argv[i + 1] : fallback }
const BASE = arg('base', 'http://127.0.0.1:5199')
const WIDTHS = arg('widths', '320,375,768,1024,1440').split(',').map(Number)
const PASSES = arg('pass', 'layout,interact,states').split(',')
const ROLE_FILTER = arg('roles', '').split(',').filter(Boolean)
const SHOTS = process.argv.includes('--shots')
const OUT = path.resolve('.ui-sweep')
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true })

const ADMIN_PAGES = ['dashboard', 'notifications', 'requests', 'members', 'students', 'teachers', 'teacher-notes', 'circles', 'schedule', 'payments', 'meet', 'users', 'system']
const ROUTES = {
  anon: ['/', '/login', '/login?portal=student', '/login?portal=guardian', '/login?portal=teacher', '/management', '/teacher', '/supervisor', '/portal'],
  student: ['/portal'],
  guardian: ['/portal'],
  teacher: ['/teacher', ...['calendar', 'history', 'notifications', 'requests', 'account', 'subscriptions'].map((v) => `/teacher?view=${v}`)],
  supervisor: ['overview', 'students', 'circles', 'teachers', 'notes', 'requests', 'attendance', 'absences', 'unpaid'].map((t) => `/supervisor?tab=${t}&demo=1`),
  admin: ADMIN_PAGES.map((p) => `/management?page=${p}`),
}

const exe = process.env.CHROMIUM_PATH || undefined // set when the Playwright-pinned browser is not installed
const browser = await chromium.launch(exe ? { executablePath: exe } : {})
async function open(role, mode, width, route, collect) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 700 ? 800 : 900 }, locale: 'ar-EG', reducedMotion: 'reduce', serviceWorkers: 'block' })
  await ctx.addInitScript(() => { try { localStorage.setItem('dar-tour-done', '1'); sessionStorage.setItem('dar-pwa-dismissed', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) collect?.consoleErrors.push(m.text().slice(0, 140)) })
  page.on('pageerror', (e) => collect?.consoleErrors.push('pageerror: ' + e.message.slice(0, 140)))
  await page.route('**/*', async (r) => {
    const u = new URL(r.request().url())
    if (u.origin !== new URL(BASE).origin) return r.abort()
    if (!u.pathname.startsWith('/api/')) return r.continue()
    const res = respond(role, mode, r.request().url(), r.request().method())
    if (collect) collect.apis.push(`${r.request().method()} ${u.pathname} ${res ? res.status : 404}`)
    return r.fulfill(res ?? { status: 404, contentType: 'application/json', body: '{"message":"not mocked"}' })
  })
  await page.goto(BASE + route, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(700)
  return { ctx, page }
}

const results = { layout: [], interact: [], states: [], started: new Date().toISOString() }
const roles = Object.keys(ROUTES).filter((r) => ROLE_FILTER.length === 0 || ROLE_FILTER.includes(r))

if (PASSES.includes('layout')) for (const role of roles) for (const route of ROUTES[role]) for (const width of WIDTHS) {
  const collect = { consoleErrors: [], apis: [] }
  try {
    const { ctx, page } = await open(role, 'ok', width, route, collect)
    const m = await page.evaluate(measure)
    const finalPath = new URL(page.url()).pathname + new URL(page.url()).search
    if (SHOTS) await page.screenshot({ path: path.join(OUT, 'shots', `${role}_${route.replace(/[^a-z0-9]+/gi, '_')}_${width}.jpg`), type: 'jpeg', quality: 55 })
    results.layout.push({ role, route, width, finalPath, ...m, consoleErrors: [...new Set(collect.consoleErrors)], apiFailed: [...new Set(collect.apis.filter((a) => /\s(4|5)\d\d$/.test(a)))] })
    await ctx.close()
  } catch (e) { results.layout.push({ role, route, width, failed: String(e.message).slice(0, 120) }) }
  process.stdout.write('.')
}

if (PASSES.includes('states')) for (const role of roles) if (role !== 'anon') for (const route of ROUTES[role]) for (const mode of ['empty', 'error']) {
  try {
    const { ctx, page } = await open(role, mode, 390, route)
    const m = await page.evaluate(measure)
    results.states.push({ role, route, mode, crashed: m.crashed, hasMessage: m.hasError, blank: m.bodyLength < 40, overflowX: m.overflowX })
    await ctx.close()
  } catch (e) { results.states.push({ role, route, mode, failed: String(e.message).slice(0, 120) }) }
  process.stdout.write('s')
}

if (PASSES.includes('interact')) for (const role of roles) for (const route of ROUTES[role]) for (const width of [390, 1440]) {
  try {
    const open1 = () => open(role, 'ok', width, route)
    const r = await interact(open1, BASE)
    results.interact.push({ role, route, width, ...r })
  } catch (e) { results.interact.push({ role, route, width, failed: String(e.message).slice(0, 120) }) }
  process.stdout.write('i')
}

results.finished = new Date().toISOString()
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1))
writeReport(results, { widths: WIDTHS, base: BASE })
await browser.close()
console.log('\ndone')
