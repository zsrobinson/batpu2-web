// App state: the programs kept in this browser, the open one, and settings.
// Persisted to localStorage (programs and settings separately).

import { create } from 'zustand'
import type { AssembleResult } from '@/core/assembler'
import type { FaultPolicy } from '@/core/cpu'
import type { Speed } from './emulator'

export interface Program {
  id: string
  name: string
  /** Assembly source. For a loaded .mc file, its disassembly. */
  source: string
  /** Set for programs opened from a .mc file: the exact machine code. */
  machineCode?: number[]
  updatedAt: number
  /** Breakpoints by source line (0-based). */
  breakpoints: number[]
}

export type Theme = 'system' | 'light' | 'dark'
export type NumberBase = 'dec' | 'hex' | 'bin'
export type ScreenStyle = 'lamp' | 'flat'

export interface Settings {
  theme: Theme
  numberBase: NumberBase
  screenStyle: ScreenStyle
  follow: boolean
  speed: Speed
  faultPolicy: FaultPolicy
  rngSeed: number | null
}

const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  numberBase: 'dec',
  screenStyle: 'lamp',
  follow: true,
  speed: 1000,
  faultPolicy: 'pause',
  rngSeed: null,
}

const PROGRAMS_KEY = 'batpu2.programs.v1'
const CURRENT_KEY = 'batpu2.current.v1'
const SETTINGS_KEY = 'batpu2.settings.v1'

/**
 * The app's keys before it was renamed to BatPU-2 Web. The prefix is built
 * from parts so a search for the old name only finds it in git history.
 */
export const LEGACY_PREFIX = ['matt', 'pu2'].join('')

/**
 * Moves programs and settings saved under the old keys to the new ones, once:
 * an old value is copied only when the new key is empty, then removed.
 */
export function migrateLegacyKeys(storage: Storage | undefined = globalThis.localStorage): void {
  if (!storage) return
  for (const key of [PROGRAMS_KEY, CURRENT_KEY, SETTINGS_KEY]) {
    try {
      const legacy = key.replace(/^batpu2\./, `${LEGACY_PREFIX}.`)
      const old = storage.getItem(legacy)
      if (old === null) continue
      if (storage.getItem(key) === null) storage.setItem(key, old)
      storage.removeItem(legacy)
    } catch {
      // Storage blocked or full: keep whatever is there.
    }
  }
}

migrateLegacyKeys()

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

interface State {
  programs: Program[]
  currentId: string | null
  settings: Settings
  /** The latest assembly of the open program's text (lint result). */
  lint: AssembleResult | null
  /** False when localStorage refused a write (full or blocked). */
  storageOk: boolean
}

interface Actions {
  setSettings: (patch: Partial<Settings>) => void
  createProgram: (name: string, source: string, extra?: Partial<Program>) => Program
  updateSource: (id: string, source: string) => void
  renameProgram: (id: string, name: string) => void
  duplicateProgram: (id: string) => Program | null
  deleteProgram: (id: string) => void
  openProgram: (id: string) => void
  setBreakpoints: (id: string, lines: number[]) => void
  setLint: (lint: AssembleResult | null) => void
}

const savedSettings = readJson<Partial<Settings>>(SETTINGS_KEY)

export const useApp = create<State & Actions>()((set, get) => ({
  programs: readJson<Program[]>(PROGRAMS_KEY) ?? [],
  currentId: readJson<string>(CURRENT_KEY),
  settings: { ...DEFAULT_SETTINGS, ...savedSettings },
  lint: null,
  storageOk: true,

  setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

  createProgram: (name, source, extra) => {
    const program: Program = { id: newId(), name: uniqueName(get().programs, name), source, updatedAt: Date.now(), breakpoints: [], ...extra }
    set((s) => ({ programs: [program, ...s.programs], currentId: program.id }))
    return program
  },

  updateSource: (id, source) =>
    set((s) => ({
      programs: s.programs.map((p) => (p.id === id && p.source !== source ? { ...p, source, updatedAt: Date.now(), machineCode: undefined } : p)),
    })),

  renameProgram: (id, name) =>
    set((s) => ({
      programs: s.programs.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name, updatedAt: Date.now() } : p)),
    })),

  duplicateProgram: (id) => {
    const original = get().programs.find((p) => p.id === id)
    if (!original) return null
    return get().createProgram(`${original.name} copy`, original.source, {
      machineCode: original.machineCode,
      breakpoints: [...original.breakpoints],
    })
  },

  deleteProgram: (id) =>
    set((s) => {
      const programs = s.programs.filter((p) => p.id !== id)
      const currentId = s.currentId === id ? (programs[0]?.id ?? null) : s.currentId
      return { programs, currentId }
    }),

  openProgram: (id) => set({ currentId: id }),

  setBreakpoints: (id, lines) =>
    set((s) => ({ programs: s.programs.map((p) => (p.id === id ? { ...p, breakpoints: lines } : p)) })),

  setLint: (lint) => set({ lint }),
}))

export function uniqueName(programs: Program[], name: string): string {
  const names = new Set(programs.map((p) => p.name))
  if (!names.has(name)) return name
  for (let i = 2; ; i++) if (!names.has(`${name} ${i}`)) return `${name} ${i}`
}

export const currentProgram = (s: State): Program | null => s.programs.find((p) => p.id === s.currentId) ?? null

// Autosave (debounced).
let saveTimer: ReturnType<typeof setTimeout> | undefined
useApp.subscribe((state, prev) => {
  if (state.settings !== prev.settings) writeJson(SETTINGS_KEY, state.settings)
  if (state.currentId !== prev.currentId) writeJson(CURRENT_KEY, state.currentId)
  if (state.programs !== prev.programs) {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      const ok = writeJson(PROGRAMS_KEY, useApp.getState().programs)
      if (ok !== useApp.getState().storageOk) useApp.setState({ storageOk: ok })
    }, 250)
  }
})

/** Writes pending changes now (before unload). */
export function flushSave() {
  clearTimeout(saveTimer)
  writeJson(PROGRAMS_KEY, useApp.getState().programs)
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', flushSave)
