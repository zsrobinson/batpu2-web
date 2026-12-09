// Test-time access to mattbatwings/BatPU-2 (cloned into a temp dir, never
// vendored: the repo has no license) and a Python venv with mcschematic.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

export const ROOT = path.resolve(import.meta.dirname, '../..')
export const CACHE = process.env.MATTPU2_TEST_CACHE ?? path.join(tmpdir(), 'mattpu2-test-cache')
export const UPSTREAM_URL = 'https://github.com/mattbatwings/BatPU-2'

export function upstreamDir(): string {
  const dir = path.join(CACHE, 'BatPU-2')
  if (!existsSync(path.join(dir, 'assembler.py'))) {
    mkdirSync(CACHE, { recursive: true })
    execFileSync('git', ['clone', '--quiet', '--depth', '1', UPSTREAM_URL, dir], { stdio: 'inherit' })
  }
  return dir
}

export function venvPython(): string {
  const venv = path.join(CACHE, 'venv')
  const py = path.join(venv, 'bin', 'python')
  if (!existsSync(py)) {
    mkdirSync(CACHE, { recursive: true })
    execFileSync('python3', ['-m', 'venv', venv], { stdio: 'inherit' })
  }
  const probe = spawnSync(py, ['-c', 'import mcschematic'])
  if (probe.status !== 0) {
    execFileSync(py, ['-m', 'pip', 'install', '--quiet', 'mcschematic'], { stdio: 'inherit' })
  }
  return py
}

/** Runs a Python script with JSON on stdin and returns stdout. */
export function runPython(python: string, args: string[], input: unknown): string {
  const r = spawnSync(python, args, { input: JSON.stringify(input), maxBuffer: 1 << 30, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`python ${args.join(' ')} failed:\n${r.stderr}`)
  return r.stdout
}

export const UPSTREAM_PROGRAMS = ['2048', 'calculator', 'connect4', 'dvd', 'gol', 'helloworld', 'maze', 'minesweeper', 'tetris']
