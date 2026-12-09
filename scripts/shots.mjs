// Screenshots of the main views at desktop and phone widths, light and dark.
// Usage: node scripts/shots.mjs [baseUrl] [outDir]
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const base = process.argv[2] ?? 'http://localhost:4173'
const out = process.argv[3] ?? '/tmp/mattpu2-shots'
const only = process.env.SHOTS_ONLY
mkdirSync(out, { recursive: true })

const browser = await chromium.launch()
const views = [
  { name: 'ide', path: '/', run: false },
  { name: 'ide-running', path: '/', run: true },
  { name: 'reference', path: '/reference' },
  { name: 'minecraft', path: '/minecraft' },
  { name: 'about', path: '/about' },
]
for (const scheme of ['light', 'dark']) {
  for (const [label, width, height] of [
    ['desktop', 1440, 900],
    ['phone', 390, 844],
  ]) {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    for (const v of views) {
      if (only && !v.name.includes(only)) continue
      await page.goto(base + v.path)
      await page.waitForTimeout(500)
      if (v.run) {
        await page.evaluate(() => {
          const e = globalThis.__mattpu2
          e.setSpeed('max')
        })
        await page.getByTestId('run').click()
        await page.waitForTimeout(800)
        if (label === 'phone') await page.getByRole('tab', { name: 'Run' }).click()
        await page.waitForTimeout(300)
      }
      await page.screenshot({ path: `${out}/${v.name}-${label}-${scheme}.png`, fullPage: false })
    }
    if (errors.length) console.log(label, scheme, 'errors:', errors)
    await ctx.close()
  }
}
await browser.close()
console.log('done')
