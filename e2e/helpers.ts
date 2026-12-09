import { type Page, expect } from '@playwright/test'

/** Replaces the editor's text. */
export async function setSource(page: Page, source: string) {
  const content = page.locator('.cm-content')
  await content.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Delete')
  await page.keyboard.insertText(source)
  await expect(content).toContainText(source.split('\n')[0])
}

/** Assembles and loads with the keyboard shortcut. */
export async function assemble(page: Page) {
  await page.keyboard.press('ControlOrMeta+s')
  await expect(page.getByTestId('status')).toHaveAttribute('data-status', 'ready')
}

/** Leaves the editor so keys reach the controller. */
export async function leaveEditor(page: Page) {
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-editor.cm-focused')).toHaveCount(0)
}

export const status = (page: Page) => page.getByTestId('status')
