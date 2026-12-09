// Editor features: lint from the assembler, autocomplete, hover docs, go to
// label, the instruction-address gutter, breakpoints, and the executing line.

import { type Completion, type CompletionContext, type CompletionResult, autocompletion } from '@codemirror/autocomplete'
import { type Diagnostic as CmDiagnostic, linter, lintGutter } from '@codemirror/lint'
import { type EditorState, type Extension, RangeSet, StateEffect, StateField, type Text } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, GutterMarker, gutter, hoverTooltip, keymap } from '@codemirror/view'
import { type AssembleResult, assemble } from '@/core/assembler'
import {
  CHARSET,
  CONDITION_DOCS,
  CONDITION_GROUPS,
  INSTRUCTIONS,
  INSTRUCTION_BY_NAME,
  PORTS,
  PORT_BY_NAME,
  REGISTERS,
} from '@/core/isa'
import { classifyWord } from './language'

export interface EditorHooks {
  /** Called with every fresh assembly of the text (debounced lint). */
  onLint: (result: AssembleResult) => void
  /** Ctrl/Cmd+S and F5. */
  onAssemble: () => void
  onBreakpointsChange: (lines: number[]) => void
  /** Live register value for hovers, or null when nothing is loaded. */
  registerValue: (index: number) => number | null
  /** Latest assembly result (for completions, hovers, go to). */
  latest: () => AssembleResult | null
  /** Whether the text is editable. */
  readOnly: boolean
}

// ---------------------------------------------------------------- words

const isBreak = (c: string) => /\s/.test(c) || c === '/' || c === ';' || c === '#'

/** The word around a document position (the assembler's notion of a word). */
export function wordAt(doc: Text, pos: number): { from: number; to: number; text: string } | null {
  const line = doc.lineAt(pos)
  const text = line.text
  const cut = text.search(/[/;#]/)
  const end = cut === -1 ? text.length : cut
  let i = pos - line.from
  if (i > end) return null
  let s = i
  while (s > 0 && !isBreak(text[s - 1])) s--
  while (i < end && !isBreak(text[i])) i++
  if (s === i) return null
  return { from: line.from + s, to: line.from + i, text: text.slice(s, i) }
}

// ---------------------------------------------------------------- breakpoints

class BreakpointMarker extends GutterMarker {
  readonly active: boolean
  constructor(active: boolean) {
    super()
    this.active = active
  }
  eq(other: BreakpointMarker) {
    return other.active === this.active
  }
  toDOM() {
    const el = document.createElement('span')
    el.className = this.active ? 'cm-bp' : 'cm-bp cm-bp-inactive'
    el.title = this.active ? 'Breakpoint (click to remove)' : 'Breakpoint on a line without an instruction'
    return el
  }
}
const bpMarker = new BreakpointMarker(true)

export const toggleBreakpointEffect = StateEffect.define<{ pos: number; on: boolean }>({
  map: (v, m) => ({ pos: m.mapPos(v.pos), on: v.on }),
})
export const setBreakpointsEffect = StateEffect.define<number[]>()

export const breakpointField = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(set, tr) {
    set = set.map(tr.changes)
    for (const e of tr.effects) {
      if (e.is(toggleBreakpointEffect)) {
        if (e.value.on) set = set.update({ add: [bpMarker.range(e.value.pos)] })
        else set = set.update({ filter: (from) => from !== e.value.pos })
      } else if (e.is(setBreakpointsEffect)) {
        const doc = tr.state.doc
        const ranges = e.value
          .filter((l) => l >= 0 && l < doc.lines)
          .sort((a, b) => a - b)
          .map((l) => bpMarker.range(doc.line(l + 1).from))
        set = RangeSet.of(ranges, true)
      }
    }
    return set
  },
})

export function breakpointLines(state: EditorState): number[] {
  const lines = new Set<number>()
  const iter = state.field(breakpointField).iter()
  while (iter.value) {
    lines.add(state.doc.lineAt(iter.from).number - 1)
    iter.next()
  }
  return [...lines].sort((a, b) => a - b)
}

function toggleBreakpoint(view: EditorView, pos: number) {
  const line = view.state.doc.lineAt(pos)
  let has = false
  view.state.field(breakpointField).between(line.from, line.from, () => {
    has = true
  })
  view.dispatch({ effects: toggleBreakpointEffect.of({ pos: line.from, on: !has }) })
}

// ---------------------------------------------------------------- addresses

export const setAddressesEffect = StateEffect.define<Map<number, number>>()
const addressField = StateField.define<Map<number, number>>({
  create: () => new Map(),
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setAddressesEffect)) return e.value
    return v
  },
})

class AddressMarker extends GutterMarker {
  readonly text: string
  constructor(text: string) {
    super()
    this.text = text
  }
  eq(other: AddressMarker) {
    return other.text === this.text
  }
  toDOM() {
    return document.createTextNode(this.text)
  }
}

// ---------------------------------------------------------------- executing line

export type ExecKind = 'paused' | 'running' | 'fault' | 'halted'
export const setExecLineEffect = StateEffect.define<{ line: number; kind: ExecKind } | null>()

const execField = StateField.define<{ deco: DecorationSet; line: number | null }>({
  create: () => ({ deco: Decoration.none, line: null }),
  update(v, tr) {
    let next = { deco: v.deco.map(tr.changes), line: v.line }
    for (const e of tr.effects) {
      if (!e.is(setExecLineEffect)) continue
      if (e.value === null || e.value.line >= tr.state.doc.lines) {
        next = { deco: Decoration.none, line: null }
      } else {
        const l = tr.state.doc.line(e.value.line + 1)
        next = {
          deco: Decoration.set([Decoration.line({ class: `cm-exec cm-exec-${e.value.kind}` }).range(l.from)]),
          line: e.value.line,
        }
      }
    }
    return next
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
})

class ExecMarker extends GutterMarker {
  toDOM() {
    const el = document.createElement('span')
    el.className = 'cm-exec-arrow'
    el.setAttribute('aria-hidden', 'true')
    return el
  }
}
const execMarker = new ExecMarker()

/** An empty marker so every line has a gutter element to click and hover. */
class BlankMarker extends GutterMarker {
  toDOM() {
    return document.createElement('span')
  }
}
const blankMarker = new BlankMarker()

// ---------------------------------------------------------------- completion

const instructionCompletions: Completion[] = INSTRUCTIONS.map((d) => ({
  label: d.mnemonic,
  type: d.opcode === undefined ? 'function' : 'keyword',
  detail: d.operands.map((o) => (o.optional ? `[${o.name}]` : o.name)).join(' '),
  info: `${d.summary} ${d.pseudocode !== '—' ? `(${d.pseudocode})` : ''}${d.expands ? ` Expands to ${d.expands}.` : ''}`,
  apply: d.operands.length ? `${d.mnemonic} ` : d.mnemonic,
}))

const registerCompletions: Completion[] = REGISTERS.map((r, i) => ({
  label: r,
  type: 'variable',
  detail: i === 0 ? 'always 0' : undefined,
  boost: 2,
}))
const conditionCompletions: Completion[] = CONDITION_GROUPS.flatMap((g, i) =>
  g.map((name) => ({ label: name, type: 'constant', detail: `condition ${i}`, info: CONDITION_DOCS[i] })),
)
const portCompletions: Completion[] = PORTS.map((p) => ({
  label: p.name,
  type: 'property',
  detail: `${p.address} · ${p.direction}`,
  info: p.doc,
}))
const charCompletions: Completion[] = [...CHARSET].map((c, i) => ({
  label: `"${c}"`,
  type: 'text',
  detail: `${i}`,
}))

function completionSource(hooks: EditorHooks) {
  return (ctx: CompletionContext): CompletionResult | null => {
    const line = ctx.state.doc.lineAt(ctx.pos)
    const before = line.text.slice(0, ctx.pos - line.from)
    if (/[/;#]/.test(before)) return null
    const m = /[^\s]*$/.exec(before)
    const word = m ? m[0] : ''
    const from = ctx.pos - word.length
    const words = before.slice(0, from - line.from).trim().split(/\s+/).filter(Boolean)
    if (words[0]?.startsWith('.')) words.shift()
    if (!ctx.explicit && word.length === 0) return null
    const latest = hooks.latest()
    const labels: Completion[] = latest
      ? [...latest.labels.values()].map((l) => ({ label: l.name, type: 'class', detail: `address ${l.value}` }))
      : []
    const defines: Completion[] = latest
      ? [...latest.defines.values()].map((d) => ({ label: d.name, type: 'constant', detail: `= ${d.value}` }))
      : []
    if (words.length === 0) {
      if (word.startsWith('.')) return null
      return {
        from,
        options: [...instructionCompletions, { label: 'define', type: 'keyword', detail: 'name value', apply: 'define ' }],
        validFor: /^\w*$/,
      }
    }
    const op = words[0].toLowerCase()
    if (op === 'define') return null
    const doc = INSTRUCTION_BY_NAME.get(op)
    const index = words.length - 1
    const kind = doc?.operands[index]?.kind
    let options: Completion[]
    switch (kind) {
      case 'reg':
        options = [...registerCompletions, ...defines]
        break
      case 'cond':
        options = conditionCompletions
        break
      case 'addr':
        options = [...labels, ...defines]
        break
      case 'imm':
        options = [...portCompletions, ...defines, ...labels, ...charCompletions]
        break
      case 'offset':
        options = defines
        break
      default:
        options = []
    }
    if (options.length === 0) return null
    return { from, options, validFor: /^[\w.'"]*$/ }
  }
}

// ---------------------------------------------------------------- hover

function hover(hooks: EditorHooks) {
  return hoverTooltip((view, pos) => {
    const w = wordAt(view.state.doc, pos)
    if (!w) return null
    const lower = w.text.toLowerCase()
    const kind = classifyWord(lower)
    const latest = hooks.latest()
    let title = ''
    let body = ''
    let code = ''
    switch (kind) {
      case 'opcode':
      case 'pseudo': {
        const d = INSTRUCTION_BY_NAME.get(lower)
        if (!d) return null
        title = `${d.mnemonic} ${d.operands.map((o) => (o.optional ? `[${o.name}]` : o.name)).join(' ')}`
        body = d.summary
        code = `${d.pseudocode}${d.flags !== '—' ? `   flags: ${d.flags}` : ''}${d.expands ? `\n= ${d.expands}` : ''}`
        break
      }
      case 'register': {
        const i = Number(lower.slice(1))
        const v = hooks.registerValue(i)
        title = lower
        body = i === 0 ? 'Always reads 0; writes are discarded.' : `Register ${i}.`
        if (v !== null) code = `= ${v}  (0x${v.toString(16).padStart(2, '0')}, 0b${v.toString(2).padStart(8, '0')})`
        break
      }
      case 'condition': {
        const i = CONDITION_GROUPS.findIndex((g) => g.includes(lower))
        title = `${lower}  (condition ${i})`
        body = CONDITION_DOCS[i]
        code = CONDITION_GROUPS[i].join('  ')
        break
      }
      case 'port': {
        const p = PORT_BY_NAME.get(lower)
        if (!p) return null
        title = `${p.name}  (${p.address})`
        body = p.doc
        code = p.direction === 'store' ? 'Write with STR' : 'Read with LOD'
        break
      }
      case 'label': {
        const l = latest?.labels.get(lower)
        title = lower
        body = l ? `Label at address ${l.value}, line ${l.line + 1}.` : 'Label not defined.'
        break
      }
      case 'char': {
        const i = CHARSET.toLowerCase().indexOf(lower.slice(1, -1))
        if (i < 0) return null
        title = w.text
        body = `Character code ${i}.`
        break
      }
      case 'name': {
        const d = latest?.defines.get(lower)
        if (!d) return null
        title = lower
        body = `Defined on line ${d.line + 1}.`
        code = `= ${d.value}`
        break
      }
      default:
        return null
    }
    return {
      pos: w.from,
      end: w.to,
      above: true,
      create() {
        const dom = document.createElement('div')
        dom.className = 'cm-doc-tooltip'
        const h = document.createElement('div')
        h.className = 'cm-doc-title'
        h.textContent = title
        dom.append(h)
        if (body) {
          const p = document.createElement('div')
          p.textContent = body
          dom.append(p)
        }
        if (code) {
          const c = document.createElement('pre')
          c.textContent = code
          dom.append(c)
        }
        return { dom }
      },
    }
  })
}

// ---------------------------------------------------------------- go to label

export function goToDefinition(view: EditorView, hooks: EditorHooks, pos = view.state.selection.main.head): boolean {
  const w = wordAt(view.state.doc, pos)
  if (!w) return false
  const latest = hooks.latest()
  const name = w.text.toLowerCase()
  const def = latest?.labels.get(name) ?? latest?.defines.get(name)
  if (!def) return false
  const line = view.state.doc.line(def.line + 1)
  const anchor = line.from + def.from
  view.dispatch({ selection: { anchor, head: line.from + def.to }, scrollIntoView: true })
  view.focus()
  return true
}

// ---------------------------------------------------------------- everything

export function editorExtensions(hooks: EditorHooks): Extension[] {
  const lint = linter(
    (view) => {
      const result = assemble(view.state.doc.toString())
      hooks.onLint(result)
      // Refresh the address gutter on the next tick (not inside the lint pass).
      queueMicrotask(() => view.dispatch({ effects: setAddressesEffect.of(result.lineToAddress) }))
      const doc = view.state.doc
      return result.diagnostics.map((d): CmDiagnostic => {
        const line = doc.line(Math.min(d.line + 1, doc.lines))
        return {
          from: Math.min(line.from + d.from, line.to),
          to: Math.min(line.from + d.to, line.to),
          severity: d.severity,
          message: d.message,
          source: 'assembler',
        }
      })
    },
    { delay: 250 },
  )

  return [
    breakpointField,
    addressField,
    execField,
    gutter({
      class: 'cm-bp-gutter',
      markers: (v) => v.state.field(breakpointField),
      lineMarker(view, line) {
        const exec = view.state.field(execField)
        if (exec.line !== null && view.state.doc.lineAt(line.from).number - 1 === exec.line) return execMarker
        return blankMarker
      },
      lineMarkerChange: (u) => u.transactions.some((tr) => tr.effects.some((e) => e.is(setExecLineEffect))),
      initialSpacer: () => blankMarker,
      domEventHandlers: {
        mousedown(view, line) {
          toggleBreakpoint(view, line.from)
          return true
        },
      },
    }),
    gutter({
      class: 'cm-address-gutter',
      lineMarker(view, line) {
        const n = view.state.doc.lineAt(line.from).number - 1
        const a = view.state.field(addressField).get(n)
        return a === undefined ? null : new AddressMarker(String(a).padStart(4, '0'))
      },
      lineMarkerChange: (u) => u.transactions.some((tr) => tr.effects.some((e) => e.is(setAddressesEffect))),
      initialSpacer: () => new AddressMarker('0000'),
    }),
    lint,
    lintGutter(),
    autocompletion({ override: [completionSource(hooks)], icons: false }),
    hover(hooks),
    EditorView.updateListener.of((u) => {
      if (u.transactions.some((tr) => tr.effects.some((e) => e.is(toggleBreakpointEffect) || e.is(setBreakpointsEffect))) || (u.docChanged && u.state.field(breakpointField).size > 0)) {
        hooks.onBreakpointsChange(breakpointLines(u.state))
      }
    }),
    EditorView.domEventHandlers({
      mousedown(e, view) {
        if (!(e.metaKey || e.ctrlKey) || e.button !== 0) return false
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
        if (pos === null) return false
        if (goToDefinition(view, hooks, pos)) {
          e.preventDefault()
          return true
        }
        return false
      },
    }),
    keymap.of([
      { key: 'Mod-s', preventDefault: true, run: () => (hooks.onAssemble(), true) },
      { key: 'F5', preventDefault: true, run: () => (hooks.onAssemble(), true) },
      { key: 'F12', run: (view) => goToDefinition(view, hooks) },
      // Leave the editor so keys reach the controller (as in Batpu2-VM).
      { key: 'Escape', run: (view) => (view.contentDOM.blur(), true) },
      {
        key: 'F9',
        preventDefault: true,
        run: (view) => (toggleBreakpoint(view, view.state.selection.main.head), true),
      },
    ]),
    EditorView.editable.of(!hooks.readOnly),
  ]
}
