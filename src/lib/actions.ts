// What the toolbar, menus, shortcuts and drag-and-drop do.

import { toast } from 'sonner'
import { type AssembleResult, assemble, toMcText } from '@/core/assembler'
import { disassemble, parseMc } from '@/core/machinecode'
import { schematicFile } from '@/core/schematic'
import { decodeShare, encodeShare } from '@/core/share'
import { type LoadedProgram, emulator } from './emulator'
import { type Program, currentProgram, useApp } from './store'

/**
 * mattbatwings' programs, fetched from GitHub when opened, each with the
 * speed it plays well at (Tetris drops a row every ~470 instructions, so it
 * wants about 1,500/s; Life needs ~5,000 instructions per generation).
 */
export const UPSTREAM_EXAMPLES: { file: string; name: string; note: string; speed: number }[] = [
  { file: 'helloworld', name: 'Hello world', note: 'Writes HELLOWORLD', speed: 1000 },
  { file: 'dvd', name: 'DVD logo', note: 'A bouncing logo', speed: 20_000 },
  { file: 'gol', name: 'Game of Life', note: 'Conway’s Life', speed: 50_000 },
  { file: 'maze', name: 'Maze', note: 'Generates a maze', speed: 10_000 },
  { file: 'tetris', name: 'Tetris', note: 'by Eithanz', speed: 1500 },
  { file: '2048', name: '2048', note: 'Slide the tiles', speed: 20_000 },
  { file: 'minesweeper', name: 'Minesweeper', note: 'Clear the field', speed: 20_000 },
  { file: 'connect4', name: 'Connect 4', note: 'Two players', speed: 20_000 },
  { file: 'calculator', name: 'Calculator', note: 'Uses the controller', speed: 20_000 },
]
export const UPSTREAM_REPO = 'https://github.com/mattbatwings/BatPU-2'
const RAW = 'https://raw.githubusercontent.com/mattbatwings/BatPU-2/main/programs'

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

function labelMap(r: AssembleResult): Map<number, string> {
  const m = new Map<number, string>()
  for (const l of r.labels.values()) if (!m.has(l.value)) m.set(l.value, l.name)
  return m
}

/** Builds what the emulator loads from a program and its assembly. */
function toLoaded(p: Program, r: AssembleResult): LoadedProgram {
  return {
    name: p.name,
    words: p.machineCode ? Uint16Array.from(p.machineCode) : r.words,
    addressToLine: r.addressToLine,
    lineToAddress: r.lineToAddress,
    labelAt: labelMap(r),
    source: p.source,
  }
}

/** Maps breakpoint lines to addresses (a line without an instruction uses the next one). */
export function syncBreakpoints() {
  const p = currentProgram(useApp.getState())
  const loaded = emulator.program
  if (!p || !loaded) {
    emulator.setBreakpoints([])
    return
  }
  const addresses: number[] = []
  const lines = [...loaded.lineToAddress.keys()].sort((a, b) => a - b)
  for (const bl of p.breakpoints) {
    const next = lines.find((l) => l >= bl)
    if (next !== undefined) addresses.push(loaded.lineToAddress.get(next) as number)
  }
  emulator.setBreakpoints(addresses)
}

/** Assembles the open program and loads it into the CPU. */
export function assembleAndLoad(options: { quiet?: boolean } = {}): boolean {
  const state = useApp.getState()
  const p = currentProgram(state)
  if (!p) return false
  const r = assemble(p.source)
  state.setLint(r)
  if (!r.ok && !p.machineCode) {
    const n = r.diagnostics.filter((d) => d.severity === 'error').length
    toast.error(`${plural(n, 'error')} to fix before this can run`, {
      description: r.diagnostics.find((d) => d.severity === 'error')?.message,
      id: 'assemble',
    })
    return false
  }
  emulator.load(toLoaded(p, r))
  syncBreakpoints()
  if (!options.quiet) {
    const warnings = r.diagnostics.filter((d) => d.severity === 'warning').length
    toast.success(`Assembled ${plural(emulator.program?.words.length ?? 0, 'instruction')}`, {
      description: warnings ? plural(warnings, 'warning') : undefined,
      id: 'assemble',
      duration: 1800,
    })
  }
  return true
}

/** True when the editor text differs from what is loaded. */
export function isStale(p: Program | null): boolean {
  return !!p && !!emulator.program && emulator.program.source !== p.source
}

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const fileBase = (name: string) => name.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'program'

function wordsFor(p: Program): Uint16Array | null {
  if (p.machineCode) return Uint16Array.from(p.machineCode)
  const r = assemble(p.source)
  useApp.getState().setLint(r)
  if (!r.ok) {
    toast.error('Fix the errors first', { description: r.diagnostics.find((d) => d.severity === 'error')?.message })
    return null
  }
  return r.words
}

export function downloadSource() {
  const p = currentProgram(useApp.getState())
  if (p) download(`${fileBase(p.name)}.as`, p.source, 'text/plain')
}

export function downloadMc() {
  const p = currentProgram(useApp.getState())
  if (!p) return
  const words = wordsFor(p)
  if (words) download(`${fileBase(p.name)}.mc`, toMcText(words), 'text/plain')
}

export function downloadSchem() {
  const p = currentProgram(useApp.getState())
  if (!p) return
  const words = wordsFor(p)
  if (!words) return
  const data = schematicFile(words)
  download(`${fileBase(p.name)}.schem`, data.slice().buffer, 'application/octet-stream')
}

export async function copyShareLink() {
  const p = currentProgram(useApp.getState())
  if (!p) return
  const url = `${location.origin}/#${encodeShare({ name: p.name, source: p.source })}`
  try {
    await navigator.clipboard.writeText(url)
    toast.success('Share link copied', { description: url.length > 2000 ? 'It’s long; some apps may cut it off.' : undefined })
  } catch {
    window.prompt('Copy this link', url)
  }
}

/** Opens a program shared through the URL hash, if there is one. */
export function importFromHash(): boolean {
  const shared = decodeShare(location.hash)
  if (!shared) return false
  history.replaceState(null, '', location.pathname + location.search)
  const state = useApp.getState()
  const existing = state.programs.find((p) => p.source === shared.source)
  if (existing) state.openProgram(existing.id)
  else state.createProgram(shared.name, shared.source)
  toast.success(`Opened “${shared.name}” from a share link`)
  return true
}

/** Opens .as and .mc files (picker or drop). */
export async function openFiles(files: FileList | File[]) {
  let opened = 0
  for (const file of Array.from(files)) {
    const name = file.name.replace(/\.(as|mc|txt)$/i, '')
    let text: string
    try {
      text = (await file.text()).replace(/^﻿/, '')
    } catch {
      toast.error(`Couldn’t read ${file.name}`)
      continue
    }
    if (/\.mc$/i.test(file.name)) {
      const parsed = parseMc(text)
      if (!parsed.ok) {
        toast.error(`${file.name} isn’t a machine code file`, { description: parsed.error })
        continue
      }
      const d = disassemble(parsed.words)
      const header = `// Disassembled from ${file.name} (${plural(parsed.words.length, 'instruction')}).\n// Editing this turns it back into an assembly program.\n`
      useApp.getState().createProgram(name, header + d.text, { machineCode: [...parsed.words] })
    } else {
      useApp.getState().createProgram(name, text)
    }
    opened++
  }
  if (opened > 0) assembleAndLoad({ quiet: true })
}

export function pickFiles() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.as,.mc,.txt'
  input.multiple = true
  input.onchange = () => {
    if (input.files) void openFiles(input.files)
  }
  input.click()
}

/** Fetches one of mattbatwings' programs and opens it. Returns false on failure. */
export async function openUpstreamExample(
  example: (typeof UPSTREAM_EXAMPLES)[number],
  options: { quiet?: boolean } = {},
): Promise<boolean> {
  const { file, name, speed } = example
  const id = options.quiet ? undefined : toast.loading(`Fetching ${file}.as from mattbatwings/BatPU-2`)
  try {
    const res = await fetch(`${RAW}/${file}.as`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const text = await res.text()
    const state = useApp.getState()
    const existing = state.programs.find((p) => p.source === text)
    if (existing) state.openProgram(existing.id)
    else state.createProgram(`${name} (mattbatwings)`, text)
    state.setSettings({ speed })
    if (id !== undefined) toast.success(`Opened ${name}`, { id, duration: 1800 })
    emulator.unload()
    assembleAndLoad({ quiet: true })
    return true
  } catch (e) {
    toast.error(`Couldn’t fetch ${file}.as from GitHub`, { id, description: e instanceof Error ? e.message : String(e) })
    return false
  }
}

/**
 * A first visit: opens mattbatwings' Hello world from GitHub, or an empty
 * program if it can't be fetched.
 */
export async function openFirstProgram() {
  const ok = await openUpstreamExample(UPSTREAM_EXAMPLES[0], { quiet: true })
  if (ok) return
  useApp.getState().createProgram('Untitled', '// A new BatPU-2 program\n')
  toast.error('Couldn’t load the Hello world example', {
    description: 'Opened an empty program instead. Examples load from GitHub when you’re online.',
  })
  assembleAndLoad({ quiet: true })
}

export function newProgram() {
  useApp.getState().createProgram('Untitled', '// A new BatPU-2 program\n\n')
  emulator.unload()
}
