import { expect, test } from '@playwright/test'
import { assemble, setSource, status } from './helpers'

test('phone layout: tabs, run view, touch controller', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('tab', { name: 'Run' })).toBeVisible()
  await expect(page.getByTestId('screen')).toBeVisible()
  // No horizontal scroll.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await page.getByRole('tab', { name: 'Code' }).click()
  await setSource(page, 'LDI r1 controller_input\nLDI r3 show_number\n.loop\nLOD r1 r2\nSTR r3 r2\nJMP .loop\n')
  await assemble(page)
  await page.getByRole('tab', { name: 'Run' }).click()
  await page.getByTestId('run').click()
  await expect(status(page)).toHaveAttribute('data-status', 'running')

  const up = page.getByRole('button', { name: /^Up/ })
  const box = (await up.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  // A tap is short; hold with pointer events to check the byte.
  await up.dispatchEvent('pointerdown', { pointerId: 7, pointerType: 'touch', bubbles: true, clientX: box.x + 5, clientY: box.y + 5 })
  await expect(page.getByTestId('number-display')).toHaveAttribute('data-text', '8')
  await up.dispatchEvent('pointerup', { pointerId: 7, pointerType: 'touch', bubbles: true })
  await expect(page.getByTestId('number-display')).toHaveAttribute('data-text', '0')

  await page.getByRole('tab', { name: 'State' }).click()
  await expect(page.getByTestId('registers')).toBeVisible()
})
