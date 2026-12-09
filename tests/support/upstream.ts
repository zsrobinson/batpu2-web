// Test-time access to mattbatwings/BatPU-2 (cloned into a temp dir, never
// vendored: the repo has no license) and a Python venv with mcschematic.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

export const ROOT = path.resolve(import.meta.dirname, '../..')
export const CACHE = process.env.BATPU2_TEST_CACHE ?? path.join(tmpdir(), 'batpu2-test-cache')
export const UPSTREAM_URL = 'https://github.com/mattbatwings/BatPU-2'

/**
 * Runs `fn` while holding a lock shared by every test file (vitest runs files
 * in parallel, and a cold cache would otherwise be set up several times at
 * once). The lock is a directory: mkdir is atomic.
 */
function withLock<T>(name: string, fn: () => T): T {
  mkdirSync(CACHE, { recursive: true })
  const lock = path.join(CACHE, `${name}.lock`)
  const sleeper = new Int32Array(new SharedArrayBuffer(4))
  const deadline = Date.now() + 10 * 60_000
  for (;;) {
    try {
      mkdirSync(lock)
      break
    } catch {
      // A lock left by a crashed run is stale after 10 minutes.
      if (Date.now() - statSync(lock).mtimeMs > 10 * 60_000) rmSync(lock, { recursive: true, force: true })
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${lock}`)
      Atomics.wait(sleeper, 0, 0, 200)
    }
  }
  try {
    return fn()
  } finally {
    rmSync(lock, { recursive: true, force: true })
  }
}

export function upstreamDir(): string {
  const dir = path.join(CACHE, 'BatPU-2')
  return withLock('upstream', () => {
    if (!existsSync(path.join(dir, 'assembler.py'))) {
      rmSync(dir, { recursive: true, force: true })
      execFileSync('git', ['clone', '--quiet', '--depth', '1', UPSTREAM_URL, dir], { stdio: 'inherit' })
    }
    return dir
  })
}

export function venvPython(): string {
  const venv = path.join(CACHE, 'venv')
  const py = path.join(venv, 'bin', 'python')
  return withLock('venv', () => {
    if (!existsSync(py)) execFileSync('python3', ['-m', 'venv', venv], { stdio: 'inherit' })
    const probe = spawnSync(py, ['-c', 'import mcschematic'])
    if (probe.status !== 0) execFileSync(py, ['-m', 'pip', 'install', '--quiet', 'mcschematic'], { stdio: 'inherit' })
    return py
  })
}

/** Runs a Python script with JSON on stdin and returns stdout. */
export function runPython(python: string, args: string[], input: unknown): string {
  const r = spawnSync(python, args, { input: JSON.stringify(input), maxBuffer: 1 << 30, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`python ${args.join(' ')} failed:\n${r.stderr}`)
  return r.stdout
}

export const UPSTREAM_PROGRAMS = ['2048', 'calculator', 'connect4', 'dvd', 'gol', 'helloworld', 'maze', 'minesweeper', 'tetris']
