import { chromium } from '@playwright/test'
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: process.argv[2] ?? 'dark' })
const p = await ctx.newPage()
const errs = []; p.on('pageerror', e => errs.push(e.message))
await p.goto('http://localhost:4174/'); await p.waitForTimeout(800)
for (const [name, ms] of [['Snake', 3000], ['Game of Life', 3000], ['Pong', 3000], ['Shapes', 1500], ['Bounce', 2000], ['Counter', 1500]]) {
  await p.getByTestId('program-menu').click()
  await p.getByRole('menuitem', { name: 'Examples' }).click()
  await p.getByRole('menuitem', { name: new RegExp('^' + name) }).first().click()
  await p.waitForTimeout(400)
  await p.getByTestId('run').click()
  await p.waitForTimeout(ms)
  await p.screenshot({ path: `/tmp/mattpu2-shots/demo-${name.replace(/ /g,'')}-${process.argv[2] ?? 'dark'}.png` })
  console.log(name, await p.getByTestId('status').getAttribute('data-status'), await p.evaluate(() => globalThis.__mattpu2.speed))
}
console.log('errors', errs)
await b.close()
