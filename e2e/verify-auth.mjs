// Verify the "no login required" state (AUTH_GATING_ENABLED = false, set
// 2026-11-26 after the production Supabase project was deleted):
//  1. The header shows NO Sign in button.
//  2. Batch ZIP downloads always fire (1st AND 2nd), no login modal ever opens.
// The auth code/UI stay in the repo dormant; flip the flag back on to restore.
import puppeteer from 'puppeteer-core'
import { fileURLToPath } from 'url'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = process.env.PAGE_URL || 'http://localhost:4173'
const IMG = fileURLToPath(new URL('./mobile-big.png', import.meta.url))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const waitFor = async (fn, t = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < t) { try { const v = await fn(); if (v) return v } catch {} await sleep(150) } return null }
let pass = 0, fail = 0
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`) }

const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', args: ['--no-sandbox'] })
const page = await browser.newPage()
await page.setViewport({ width: 1400, height: 900 })
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(e.message))

// ── 1. Home: no Sign in button in the header ──
await page.goto(BASE + '/', { waitUntil: 'networkidle2', timeout: 60000 })
await sleep(300)
const headerText = await page.evaluate(() => document.querySelector('header')?.textContent || '')
check('header has no Sign in button', !/(^|\s)(登录|Sign in)(\s|$)/.test(headerText))

// ── 2. Batch downloads: unlimited, no login modal ──
await page.goto(BASE + '/compress', { waitUntil: 'networkidle2', timeout: 60000 })
await page.evaluate(() => {
  localStorage.removeItem('spm-free-dl')
  window.__dl = []
  const orig = HTMLAnchorElement.prototype.click
  HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl.push(this.download); return orig.call(this) }
})
const toggled = await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((x) => /^批量$|^Batch$/.test((x.textContent || '').trim()))
  if (!b) return false
  b.click()
  return true
})
check('switched to batch mode', !!toggled)
await sleep(300)

const chooserPromise = page.waitForFileChooser()
await page.evaluate(() => { document.querySelector('input[type=file]').click() })
const chooser = await chooserPromise
await chooser.accept([IMG, IMG])
const dlLabel = await waitFor(() => page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('↓'))
  return b ? (b.textContent || '').replace(/↓/g, '').trim() : null
}), 30000)
check('download button rendered after processing', !!dlLabel, dlLabel || '')

const clickDownload = () => page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('↓'))
  if (b) { b.click(); return true }
  return false
})

await clickDownload()
const fired1 = await waitFor(() => page.evaluate(() => window.__dl.length > 0), 30000)
check('1st batch download fires', !!fired1, JSON.stringify(await page.evaluate(() => window.__dl)))

await sleep(300)
await clickDownload()
await sleep(1500)
const n = await page.evaluate(() => window.__dl.length)
const modalOpen = await page.evaluate(() => !!document.querySelector('input[type=email]'))
check('2nd download also fires (no quota)', n === 2, `${n} downloads`)
check('no login modal opens', !modalOpen)

console.log(`\n=== ${pass} passed, ${fail} failed ===`)
if (pageErrors.length) console.log('page errors:', pageErrors)
await browser.close()
if (fail > 0) process.exit(1)
