// Test-only BatPU-2 programs (not shipped in the app). They exercise the
// CPU and devices end to end in tests/unit/programs.test.ts.

import { readFileSync } from 'node:fs'
import path from 'node:path'

export interface Fixture {
  id: string
  source: string
}

const file = (name: string) => readFileSync(path.join(import.meta.dirname, `${name}.as`), 'utf8')

export const FIXTURES: Fixture[] = [
  { id: 'hello', source: file('hello') },
  { id: 'counter', source: file('counter') },
  { id: 'shapes', source: file('shapes') },
  { id: 'bounce', source: file('bounce') },
  { id: 'snake', source: file('snake') },
  { id: 'life', source: file('life') },
  { id: 'pong', source: file('showpiece') },
]
