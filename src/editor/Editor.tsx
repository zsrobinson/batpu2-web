import { closeBrackets } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, indentUnit } from '@codemirror/language'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view'
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { AssembleResult } from '@/core/assembler'
import { emulator } from '@/lib/emulator'
import { type ExecKind, editorExtensions, setBreakpointsEffect, setExecLineEffect } from './extensions'
import { batpuHighlight, batpuLanguage } from './language'

export interface EditorHandle {
  view: EditorView | null
  /** Moves the cursor to a line (0-based) and focuses. */
  goToLine: (line: number, from?: number, to?: number) => void
}

interface Props {
  programId: string
  source: string
  breakpoints: number[]
  readOnly: boolean
  execLine: { line: number; kind: ExecKind } | null
  follow: boolean
  latest: () => AssembleResult | null
  onChange: (source: string) => void
  onLint: (r: AssembleResult) => void
  onAssemble: () => void
  onBreakpointsChange: (lines: number[]) => void
  handleRef?: React.RefObject<EditorHandle | null>
}

export function Editor(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  // Latest callbacks without rebuilding the editor.
  const cb = useRef(props)
  useLayoutEffect(() => {
    cb.current = props
  })

  const { programId, readOnly } = props

  useEffect(() => {
    if (!host.current) return
    const state = EditorState.create({
      doc: cb.current.source,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentUnit.of('  '),
        batpuLanguage,
        batpuHighlight,
        bracketMatching(),
        closeBrackets(),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        EditorView.contentAttributes.of({ 'aria-label': 'Assembly source', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
        ...editorExtensions({
          onLint: (r) => cb.current.onLint(r),
          onAssemble: () => cb.current.onAssemble(),
          onBreakpointsChange: (lines) => cb.current.onBreakpointsChange(lines),
          registerValue: (i) => (emulator.status === 'empty' ? null : emulator.machine.regs[i]),
          latest: () => cb.current.latest(),
          readOnly,
        }),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) cb.current.onChange(u.state.doc.toString())
        }),
        EditorState.readOnly.of(readOnly),
      ],
    })
    const view = new EditorView({ state, parent: host.current })
    viewRef.current = view
    view.dispatch({ effects: setBreakpointsEffect.of(cb.current.breakpoints) })
    if (cb.current.handleRef) {
      cb.current.handleRef.current = {
        view,
        goToLine(line, from, to) {
          const doc = view.state.doc
          const l = doc.line(Math.min(Math.max(line + 1, 1), doc.lines))
          const anchor = Math.min(l.from + (from ?? 0), l.to)
          const head = Math.min(l.from + (to ?? from ?? 0), l.to)
          view.dispatch({ selection: { anchor, head }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) })
          view.focus()
        },
      }
    }
    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [programId, readOnly])

  // Replace the text if it changed from outside (e.g. a share link or file).
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const current = view.state.doc.toString()
    if (current !== props.source) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: props.source } })
    }
  }, [props.source])

  // Executing line.
  const execLine = props.execLine?.line ?? null
  const execKind = props.execLine?.kind ?? null
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const exec = execLine === null || execKind === null ? null : { line: execLine, kind: execKind }
    const effects = [setExecLineEffect.of(exec)]
    if (exec && cb.current.follow && exec.line < view.state.doc.lines) {
      const pos = view.state.doc.line(exec.line + 1).from
      const rect = view.lineBlockAt(pos)
      const top = view.scrollDOM.scrollTop
      const height = view.scrollDOM.clientHeight
      if (rect.top < top + 24 || rect.bottom > top + height - 24) {
        effects.push(EditorView.scrollIntoView(pos, { y: 'center' }) as never)
      }
    }
    view.dispatch({ effects })
  }, [execLine, execKind, programId])

  return <div ref={host} className="h-full min-h-0 overflow-hidden" />
}
