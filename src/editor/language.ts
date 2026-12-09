// BatPU-2 assembly for CodeMirror: a stream tokenizer that mirrors the
// assembler's view of a line (comment at the first / ; #, words split on
// whitespace, case-insensitive).

import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { Tag, tags as t } from '@lezer/highlight'
import { CHARSET, CONDITION_GROUPS, OPCODES, PORTS, PSEUDO_OPS, isPyWhitespace } from '@/core/isa'

export const batTags = {
  opcode: Tag.define(),
  pseudo: Tag.define(),
  register: Tag.define(),
  condition: Tag.define(),
  port: Tag.define(),
  label: Tag.define(),
  labelDef: Tag.define(),
  define: Tag.define(),
  defineName: Tag.define(),
  number: Tag.define(),
  char: Tag.define(),
  comment: Tag.define(),
  invalid: Tag.define(),
}

const OPCODE_SET = new Set<string>(OPCODES)
const PSEUDO_SET = new Set<string>(PSEUDO_OPS)
const COND_SET = new Set(CONDITION_GROUPS.flat())
const PORT_SET = new Set(PORTS.map((p) => p.name))
const CHAR_SET = new Set<string>()
for (const c of CHARSET.toLowerCase()) {
  CHAR_SET.add(`'${c}'`)
  CHAR_SET.add(`"${c}"`)
}

export type WordKind =
  | 'opcode'
  | 'pseudo'
  | 'register'
  | 'condition'
  | 'port'
  | 'label'
  | 'define'
  | 'number'
  | 'char'
  | 'name'

export function classifyWord(word: string): WordKind {
  const w = word.toLowerCase()
  if (OPCODE_SET.has(w)) return 'opcode'
  if (PSEUDO_SET.has(w)) return 'pseudo'
  if (/^r([0-9]|1[0-5])$/.test(w)) return 'register'
  if (COND_SET.has(w)) return 'condition'
  if (PORT_SET.has(w)) return 'port'
  if (w[0] === '.') return 'label'
  if (w === 'define') return 'define'
  if (/^-?[0-9]/.test(w)) return 'number'
  if (CHAR_SET.has(w) || w === "'" || w === '"') return 'char'
  return 'name'
}

interface LineState {
  /** Index of the word on this line (0 = first). */
  word: number
  afterDefine: boolean
}

const batpu = StreamLanguage.define<LineState>({
  name: 'batpu',
  startState: () => ({ word: 0, afterDefine: false }),
  copyState: (s) => ({ ...s }),
  token(stream, state) {
    if (stream.sol()) {
      state.word = 0
      state.afterDefine = false
    }
    const ch = stream.peek()
    if (ch === undefined) return null
    if (isPyWhitespace(ch)) {
      while (!stream.eol() && isPyWhitespace(stream.peek() as string)) stream.next()
      return null
    }
    if (ch === '/' || ch === ';' || ch === '#') {
      stream.skipToEnd()
      return 'comment'
    }
    let word = ''
    while (!stream.eol()) {
      const c = stream.peek() as string
      if (isPyWhitespace(c) || c === '/' || c === ';' || c === '#') break
      word += c
      stream.next()
    }
    const index = state.word++
    const kind = classifyWord(word)
    if (state.afterDefine && index === 1) return 'defineName'
    switch (kind) {
      case 'define':
        if (index === 0) {
          state.afterDefine = true
          return 'define'
        }
        return 'name'
      case 'label':
        return index === 0 ? 'labelDef' : 'label'
      default:
        return kind
    }
  },
  tokenTable: {
    opcode: batTags.opcode,
    pseudo: batTags.pseudo,
    register: batTags.register,
    condition: batTags.condition,
    port: batTags.port,
    label: batTags.label,
    labelDef: batTags.labelDef,
    define: batTags.define,
    defineName: batTags.defineName,
    number: batTags.number,
    char: batTags.char,
    comment: batTags.comment,
    name: t.variableName,
  },
  languageData: { commentTokens: { line: '//' } },
})

export const batpuLanguage = batpu

export const batpuHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: batTags.opcode, class: 'tok-opcode' },
    { tag: batTags.pseudo, class: 'tok-pseudo' },
    { tag: batTags.register, class: 'tok-register' },
    { tag: batTags.condition, class: 'tok-condition' },
    { tag: batTags.port, class: 'tok-port' },
    { tag: batTags.label, class: 'tok-label' },
    { tag: batTags.labelDef, class: 'tok-label tok-label-def' },
    { tag: batTags.define, class: 'tok-define' },
    { tag: batTags.defineName, class: 'tok-define-name' },
    { tag: batTags.number, class: 'tok-number' },
    { tag: batTags.char, class: 'tok-char' },
    { tag: batTags.comment, class: 'tok-comment' },
    { tag: t.variableName, class: 'tok-name' },
  ]),
)
