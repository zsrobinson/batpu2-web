// Every example, opened from the menu and run at its suggested speed: no
// fault, no page or console error, and the devices change where the program
// draws. Interactive programs must react to the controller. Runs in Chromium
// only (it fetches mattbatwings' programs from GitHub).

import { type Page, expect, test } from '@playwright/test'

interface Case {
  menu: string
  /** Draws without input (screen, characters or number). */
  draws: boolean
  interactive: boolean
  upstream?: boolean
}

const CASES: Case[] = [
  { menu: 'Hello world', draws: true, interactive: false },
  { menu: 'Counter', draws: true, interactive: true },
  { menu: 'Shapes', draws: true, interactive: false },
  { menu: 'Bounce', draws: true, interactive: false },
  { menu: 'Snake', draws: true, interactive: true },
  { menu: 'Game of Life', draws: true, interactive: true },
  { menu: 'Pong', draws: true, interactive: true },
  { menu: 'Hello world', draws: true, interactive: false, upstream: true },
  { menu: 'DVD logo', draws: true, interactive: false, upstream: true },
  { menu: 'Game of Life', draws: true, interactive: false, upstream: true },
  { menu: 'Maze', draws: true, interactive: false, upstream: true },
  { menu: 'Tetris', draws: true, interactive: true, upstream: true },
  { menu: '2048', draws: true, interactive: true, upstream: true },
  { menu: 'Minesweeper', draws: true, interactive: true, upstream: true },
  { menu: 'Connect 4', draws: true, interactive: true, upstream: true },
  { menu: 'Calculator', draws: false, interactive: true, upstream: true },
]

/** A fingerprint of everything a program can show or keep. */
const fingerprint = (page: Page) =>
  page.evaluate(() => {
    const m = (globalThis as any).__mattpu2.machine
    return [m.visible.join(''), m.charText(), m.numberText()].join('|')
  })

/**
 * Replays the loaded program deterministically: warm up, then for each
 * button compare a run holding it with a run without. Returns the buttons
 * that changed the outcome.
 */
const reactingButtons = (page: Page) =>
  page.evaluate(() => {
    const e = (globalThis as any).__mattpu2
    const m = e.machine
    const words = Array.from(e.program.words as Uint16Array)
    const hash = () => [m.pc, m.regs.join(','), m.ram.join(','), m.visible.join(''), m.pending.join(''), m.charText(), m.numberText()].join('|')
    const play = (schedule: [number, number][], total: number) => {
      m.load(words)
      m.faultPolicy = 'warn'
      let seed = 12345
      m.rng = () => {
        seed = (seed * 1103515245 + 12345) >>> 0
        return (seed >>> 16) & 0xff
      }
      let done = 0
      for (const [steps, bits] of schedule) {
        m.controller = bits
        done += m.run(steps).executed
        if (m.halted) break
      }
      m.controller = 0
      m.run(Math.max(0, total - done))
      return hash()
    }
    const names = ['left', 'down', 'right', 'up', 'b', 'a', 'select', 'start']
    const out: string[] = []
    for (const warm of [20_000, 300_000]) {
      // Hold each button long enough for slow polling loops, then release.
      const base = play([[warm, 0], [60_000, 0]], warm + 200_000)
      for (let bit = 0; bit < 8; bit++) {
        const pressed = play([[warm, 0], [60_000, 1 << bit]], warm + 200_000)
        if (pressed !== base && !out.includes(names[bit])) out.push(names[bit])
      }
    }
    e.load(e.program)
    return out
  })

for (const c of CASES) {
  test(`${c.upstream ? 'mattbatwings: ' : ''}${c.menu} runs${c.interactive ? ' and reacts to the controller' : ''}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'chromium', 'Chromium only')
    test.setTimeout(90_000)
    const problems: string[] = []
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
    })
    await page.goto('/')
    await expect(page.locator('.cm-content')).toBeVisible()

    await page.getByTestId('program-menu').click()
    await page.getByRole('menuitem', { name: 'Examples' }).click()
    const submenu = page.getByRole('menu').filter({ hasText: 'From mattbatwings' })
    await expect(submenu).toBeVisible()
    const items = submenu.getByRole('menuitem', { name: new RegExp(`^${c.menu}`) })
    await expect(items).toHaveCount(c.menu === 'Hello world' || c.menu === 'Game of Life' ? 2 : 1)
    await (c.upstream ? items.last() : items.first()).click()
    await expect(page.getByTestId('program-menu')).toContainText(c.upstream ? `${c.menu} (mattbatwings)` : c.menu)
    await expect(page.getByTestId('status')).toHaveAttribute('data-status', 'ready')
    const lint = await page.evaluate(() => (globalThis as any).__mattpu2.program.words.length)
    expect(lint).toBeGreaterThan(0)

    const before = await fingerprint(page)
    await page.getByTestId('run').click()
    if (c.interactive) {
      // Real key presses reach port 255 while the program runs.
      // Note when the program reads Right + A from port 255 (the port log
      // is too short to catch it in programs that draw a lot).
      await page.evaluate(() => {
        const m = (globalThis as any).__mattpu2.machine
        const load = m.loadPort.bind(m)
        m.sawInput = false
        m.loadPort = (port: number) => {
          const v = load(port)
          if (port === 255 && v === 36) m.sawInput = true
          return v
        }
      })
      await page.keyboard.press('Escape')
      await page.keyboard.down('d')
      await page.keyboard.down('k')
      await expect.poll(() => page.evaluate(() => (globalThis as any).__mattpu2.machine.sawInput), { timeout: 10_000 }).toBe(true)
      await page.keyboard.up('d')
      await page.keyboard.up('k')
    }
    await page.waitForTimeout(3000)
    const status = await page.getByTestId('status').getAttribute('data-status')
    expect(['running', 'halted']).toContain(status)
    await expect(page.getByTestId('fault')).toHaveCount(0)
    const fault = await page.evaluate(() => (globalThis as any).__mattpu2.machine.fault)
    expect(fault).toBeNull()
    if (c.draws) expect(await fingerprint(page), 'the devices should change').not.toBe(before)

    if (c.interactive) {
      await page.evaluate(() => (globalThis as any).__mattpu2.pause())
      const buttons = await reactingButtons(page)
      info.annotations.push({ type: 'reacts to', description: buttons.join(', ') })
      console.log(`${c.menu}: reacts to ${buttons.join(', ') || 'nothing'}`)
      expect(buttons.length, 'some button should change what the program does').toBeGreaterThan(0)
    }
    expect(problems).toEqual([])
  })
}
