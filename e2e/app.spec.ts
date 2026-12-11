import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { assemble, leaveEditor, setSource, status } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.cm-content')).toBeVisible()
})

test('opens Hello world and runs it to HELLOWORLD', async ({ page }) => {
  await expect(page.getByTestId('program-menu')).toContainText('Hello world')
  await page.getByTestId('run').click()
  await expect(status(page)).toHaveAttribute('data-status', 'halted')
  await expect(page.getByTestId('char-display')).toHaveAttribute('data-text', 'HELLOWORLD')
  await expect(page.getByTestId('char-display')).toHaveAttribute('aria-label', 'Character display: HELLOWORLD')
})

test('edits, assembles and runs a program', async ({ page }) => {
  await setSource(page, 'LDI r1 show_number\nLDI r2 42\nADD r2 r2 r2\nSTR r1 r2\nHLT\n')
  await assemble(page)
  await page.getByTestId('run').click()
  await expect(status(page)).toHaveAttribute('data-status', 'halted')
  await expect(page.getByTestId('number-display')).toHaveAttribute('data-text', '84')
})

test('stops on a breakpoint at the right line', async ({ page }) => {
  await setSource(page, '// count up\nLDI r1 0\n.loop\nINC r1\nCMP r1 r2\nJMP .loop\n')
  await assemble(page)
  // Line 5 (CMP) is address 2. Click its breakpoint gutter.
  const gutterLine = page.locator('.cm-bp-gutter .cm-gutterElement').nth(5)
  await gutterLine.click()
  await expect(page.locator('.cm-bp')).toHaveCount(1)
  await page.getByTestId('run').click()
  await expect(status(page)).toHaveAttribute('data-status', 'breakpoint')
  await expect(page.getByTestId('pc')).toContainText('2')
  await expect(page.locator('.cm-exec')).toHaveText('CMP r1 r2')
  const r1 = await page.evaluate(() => (globalThis as any).__batpu2.machine.regs[1])
  expect(r1).toBe(1)
  // Resume stops on the same line one loop later.
  await page.getByTestId('run').click()
  await expect(status(page)).toHaveAttribute('data-status', 'breakpoint')
  expect(await page.evaluate(() => (globalThis as any).__batpu2.machine.regs[1])).toBe(2)
})

test('controller keys reach port 255 when the editor is not focused', async ({ page }) => {
  await setSource(page, 'LDI r1 controller_input\nLDI r3 show_number\n.loop\nLOD r1 r2\nSTR r3 r2\nJMP .loop\n')
  await assemble(page)
  await page.getByTestId('run').click()
  await expect(status(page)).toHaveAttribute('data-status', 'running')
  // Typing in the editor doesn't press buttons.
  await page.locator('.cm-content').click()
  await page.keyboard.down('w')
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => (globalThis as any).__batpu2.machine.controller)).toBe(0)
  await page.keyboard.up('w')
  await page.keyboard.press('ControlOrMeta+z')
  await leaveEditor(page)
  // Note every value the program reads from port 255.
  await page.evaluate(() => {
    const m = (globalThis as any).__batpu2.machine
    const load = m.loadPort.bind(m)
    m.reads = [] as number[]
    m.loadPort = (port: number) => {
      const v = load(port)
      if (port === 255 && !m.reads.includes(v)) m.reads.push(v)
      return v
    }
  })
  const reads = () => page.evaluate(() => (globalThis as any).__batpu2.machine.reads as number[])
  const display = page.getByTestId('number-display')
  await page.keyboard.down('w')
  await page.keyboard.down('k')
  // Up reads while it is held. A is a button: one read sees the press and resets it, even though the key is still down.
  await expect.poll(reads).toContain(40)
  await expect(display).toHaveAttribute('data-text', '8')
  await expect(page.getByRole('button', { name: /^Up/ })).toHaveAttribute('aria-pressed', 'true')
  const log = page.getByTestId('port-log')
  await expect(log).toContainText('controller_input')
  await page.keyboard.up('w')
  await page.keyboard.up('k')
  await expect(display).toHaveAttribute('data-text', '0')
  // The on-screen buttons press it too.
  const start = page.getByRole('button', { name: /^Start/ })
  await start.hover()
  await page.mouse.down()
  await expect.poll(reads).toContain(128)
  await expect(display).toHaveAttribute('data-text', '0')
  await page.mouse.up()

  // A press made while paused waits for the program, and the button shows it.
  await page.getByTestId('run').click()
  await expect(status(page)).toHaveAttribute('data-status', 'paused')
  await page.keyboard.press('j')
  const b = page.getByRole('button', { name: 'B (J)' })
  await expect(b).toHaveAttribute('data-waiting', 'true')
  await page.evaluate(() => ((globalThis as any).__batpu2.machine.reads.length = 0))
  await page.getByTestId('run').click()
  await expect.poll(reads).toContain(16)
  await expect(b).not.toHaveAttribute('data-waiting')

  // With buffering off every button reads only while held, as in Batpu2-VM.
  await page.getByTestId('settings').click()
  const buffer = page.getByRole('switch', { name: /Buffer button presses/ })
  await buffer.click()
  await page.keyboard.press('Escape')
  await expect(buffer).toBeHidden()
  await page.keyboard.down('k')
  await expect(display).toHaveAttribute('data-text', '32')
  await page.keyboard.up('k')
  await expect(display).toHaveAttribute('data-text', '0')
})

test('shows errors inline and in the problems list', async ({ page }) => {
  await setSource(page, 'LDI r1 5\nADD r1 r2\nLDI r1 300\n')
  await expect(page.locator('.cm-lintRange-error')).toHaveCount(2)
  const problems = page.getByTestId('problems')
  await expect(problems).toContainText('ADD needs 3 operands (A B C), got 2')
  await expect(problems).toContainText('Immediate 300 is out of range (-128 to 255)')
  await page.keyboard.press('ControlOrMeta+s')
  await expect(page.getByText(/2 errors to fix/)).toBeVisible()
  // Clicking a problem moves the cursor there.
  await problems.getByText('Immediate 300').click()
  await expect(page.locator('.cm-activeLine')).toHaveText('LDI r1 300')
})

test('downloads .mc and .schem files', async ({ page }) => {
  await setSource(page, 'LDI r1 5\nHLT\n')
  await page.getByTestId('program-menu').click()
  await page.getByRole('menuitem', { name: 'Download' }).click()
  const [mc] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-mc').click()])
  expect(mc.suggestedFilename()).toBe('Hello_world_mattbatwings.mc')
  expect(readFileSync(await mc.path(), 'utf8')).toBe('1000000100000101\n0001000000000000\n')

  await page.getByTestId('program-menu').click()
  await page.getByRole('menuitem', { name: 'Download' }).click()
  const [schem] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-schem').click()])
  expect(schem.suggestedFilename()).toBe('Hello_world_mattbatwings.schem')
  const nbt = gunzipSync(readFileSync(await schem.path()))
  // A named compound "Schematic".
  expect(nbt[0]).toBe(10)
  expect(nbt.subarray(3, 12).toString('latin1')).toBe('Schematic')
  expect(nbt.length).toBeGreaterThan(100_000)
})

test('keeps the program after a reload', async ({ page }) => {
  await setSource(page, '// kept across reloads\nNOP\n')
  await page.waitForTimeout(600)
  await page.reload()
  await expect(page.locator('.cm-content')).toContainText('// kept across reloads')
})

test('share links round-trip a program', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => ((globalThis as any).__copied = t) },
    })
  })
  await page.reload()
  const source = '// shared program\nLDI r1 "Z"\nHLT\n'
  await setSource(page, source)
  await page.getByTestId('program-menu').click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByTestId('rename-input').fill('Shared one')
  await page.keyboard.press('Enter')
  await page.getByTestId('program-menu').click()
  await page.getByRole('menuitem', { name: 'Copy share link' }).click()
  await expect(page.getByText('Share link copied')).toBeVisible()
  const url = (await page.evaluate(() => (globalThis as any).__copied)) as string
  expect(url).toMatch(/#share=/)

  const other = await context.browser()!.newContext()
  const fresh = await other.newPage()
  await fresh.goto(url)
  await expect(fresh.getByTestId('program-menu')).toContainText('Shared one')
  await expect(fresh.locator('.cm-content')).toContainText('LDI r1 "Z"')
  expect(await fresh.evaluate(() => location.hash)).toBe('')
  await other.close()
})

test('opens .mc files with a disassembly', async ({ page }) => {
  await page.locator('body').evaluate(() => {})
  const fileChooser = page.waitForEvent('filechooser')
  await page.getByTestId('program-menu').click()
  await page.getByRole('menuitem', { name: /Open \.as or \.mc/ }).click()
  await (await fileChooser).setFiles({
    name: 'tiny.mc',
    mimeType: 'text/plain',
    buffer: Buffer.from('1000000100000101\n1010000000000000\n'),
  })
  await expect(page.getByTestId('program-menu')).toContainText('tiny')
  await expect(page.locator('.cm-content')).toContainText('LDI r1 5')
  await expect(page.locator('.cm-content')).toContainText('JMP .addr_0')
})

test('reference page lists every opcode and port', async ({ page }) => {
  await page.getByRole('link', { name: 'Reference' }).click()
  await expect(page).toHaveURL(/\/reference$/)
  await expect(page.getByRole('heading', { name: 'BatPU-2 reference' })).toBeVisible()
  for (const m of ['NOP', 'BRH', 'STR', 'controller_input', 'clear_screen_buffer']) {
    await expect(page.getByText(m, { exact: true }).first()).toBeVisible()
  }
})

test('deep links and refreshes open each page', async ({ page }) => {
  for (const [path, heading] of [
    ['/reference', 'BatPU-2 reference'],
    ['/minecraft', 'Run it in Minecraft'],
    ['/about', 'About BatPU-2 Web'],
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    await expect(page).toHaveTitle(/BatPU-2 Web/)
  }
})

test('an unknown path shows a not-found page', async ({ page }) => {
  await page.goto('/no/such/page')
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
  await expect(page.getByTestId('not-found')).toContainText('/no/such/page')
  await expect(page).toHaveTitle('Page not found · BatPU-2 Web')
  await page.getByRole('link', { name: 'Open the editor' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('.cm-content')).toBeVisible()
})

test.describe('first visit without GitHub', () => {
  test('opens an empty program and says the example could not load', async ({ browser }) => {
    const context = await browser.newContext()
    await context.route('https://raw.githubusercontent.com/**', (route) => route.abort())
    const page = await context.newPage()
    await page.goto('/')
    await expect(page.getByText('Couldn’t load the Hello world example')).toBeVisible()
    await expect(page.getByTestId('program-menu')).toContainText('Untitled')
    await expect(page.locator('.cm-content')).toContainText('// A new BatPU-2 program')
    await context.close()
  })
})

test('first visit opens mattbatwings’ Hello world from GitHub', async ({ page }) => {
  await expect(page.getByTestId('program-menu')).toContainText('Hello world (mattbatwings)')
  await expect(page.locator('.cm-content')).toContainText('mattbatwings')
})
