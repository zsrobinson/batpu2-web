import { AlertTriangle, CircleX, FileUp, Info, Play } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppHeader } from '@/components/AppHeader'
import { Controller } from '@/components/devices/Controller'
import { CharDisplay, NumberDisplay } from '@/components/devices/Displays'
import { Screen } from '@/components/devices/Screen'
import { ProgramMenu } from '@/components/ProgramMenu'
import { CpuPanel, PortLogPanel, RamPanel, StackPanel } from '@/components/state/StatePanels'
import { RunControls, SettingsPopover, SpeedControl, StatusPill, formatSpeed } from '@/components/Toolbar'
import { Button } from '@/components/ui/button'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { AssembleResult, Diagnostic } from '@/core/assembler'
import type { EditorHandle } from '@/editor/Editor'
import type { ExecKind } from '@/editor/extensions'
import { EXAMPLES } from '@/examples'
import { assembleAndLoad, isStale, openExample, openFiles, pickFiles, syncBreakpoints } from '@/lib/actions'
import { emulator } from '@/lib/emulator'
import { useEmulator, useEmulatorThrottled, useMediaQuery } from '@/lib/hooks'
import { currentProgram, useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

// CodeMirror is a third of the app's JavaScript: load it in its own chunk,
// in parallel with the rest of the page.
const Editor = lazy(() => import('@/editor/Editor').then((m) => ({ default: m.Editor })))

function EditorLoading() {
  return <div className="p-4 font-mono text-[13px] text-muted-foreground">Loading the editor…</div>
}

// ---------------------------------------------------------------- problems

function Problems({ onJump }: { onJump: (d: Diagnostic) => void }) {
  const lint = useApp((s) => s.lint)
  const diags = lint?.diagnostics ?? []
  const errors = diags.filter((d) => d.severity === 'error').length
  const warnings = diags.length - errors
  const [open, setOpen] = useState(true)
  return (
    <section aria-label="Problems" className="flex min-h-0 flex-col border-t bg-card/40">
      <button
        type="button"
        className="flex h-8 shrink-0 items-center gap-3 px-3 text-left text-[13px] outline-none hover:bg-muted/60 focus-visible:bg-muted"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        data-testid="problems-toggle"
      >
        <span className="font-medium">Problems</span>
        <span className={cn('flex items-center gap-1', errors ? 'text-destructive' : 'text-muted-foreground')}>
          <CircleX className="size-3.5" /> {errors}
        </span>
        <span className={cn('flex items-center gap-1', warnings ? 'text-warn' : 'text-muted-foreground')}>
          <AlertTriangle className="size-3.5" /> {warnings}
        </span>
        {lint?.ok && <span className="ml-auto text-muted-foreground">{lint.words.length} instructions</span>}
      </button>
      {open && diags.length > 0 && (
        <ul className="max-h-36 min-h-0 overflow-y-auto pb-1" data-testid="problems">
          {diags.map((d, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => onJump(d)}
                className="flex w-full items-baseline gap-2 px-3 py-0.5 text-left text-[13px] outline-none hover:bg-muted focus-visible:bg-muted"
              >
                {d.severity === 'error' ? (
                  <CircleX className="size-3.5 shrink-0 translate-y-0.5 text-destructive" />
                ) : (
                  <AlertTriangle className="size-3.5 shrink-0 translate-y-0.5 text-warn" />
                )}
                <span className="min-w-0 flex-1">{d.message}</span>
                <span className="shrink-0 font-mono text-[12px] text-muted-foreground">
                  {d.line + 1}:{d.from + 1}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- banners

function RunBanner({ onJump }: { onJump: (line: number) => void }) {
  useEmulator()
  const program = useApp(currentProgram)
  const fault = emulator.fault()
  const m = emulator.machine
  if (fault) {
    const line = emulator.program?.addressToLine[fault.pc]
    return (
      <div role="alert" className="flex items-start gap-3 border-b bg-redstone-soft px-3 py-2 text-[13px]" data-testid="fault">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-redstone" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground">
            {fault.message}
            {line !== undefined && (
              <>
                {' '}
                on{' '}
                <button type="button" className="underline underline-offset-2" onClick={() => onJump(line)}>
                  line {line + 1}
                </button>
              </>
            )}
          </p>
          <p className="text-muted-foreground">Batpu2-VM would crash here. Resume to continue as the hardware does: {fault.resume.charAt(0).toLowerCase() + fault.resume.slice(1)}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => emulator.run()}>
          <Play /> Resume
        </Button>
      </div>
    )
  }
  if (m.warningCount > 0 && m.lastWarning) {
    return (
      <div className="flex items-center gap-2 border-b bg-warn-soft px-3 py-1.5 text-[13px]">
        <AlertTriangle className="size-4 shrink-0 text-warn" />
        <span className="min-w-0 flex-1 truncate">
          {m.warningCount} warning{m.warningCount === 1 ? '' : 's'}. Latest: {m.lastWarning.message} (address {m.lastWarning.pc})
        </span>
      </div>
    )
  }
  if (isStale(program) && emulator.status !== 'empty') {
    return (
      <div className="flex items-center gap-2 border-b bg-muted/60 px-3 py-1.5 text-[13px]" data-testid="stale">
        <Info className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">The code changed since it was loaded. Assemble to run the new version.</span>
        <Button size="xs" variant="outline" onClick={() => assembleAndLoad()}>
          Assemble
        </Button>
      </div>
    )
  }
  return null
}

function StatusBar() {
  useEmulatorThrottled(200)
  const lint = useApp((s) => s.lint)
  const speed = useApp((s) => s.settings.speed)
  const m = emulator.machine
  const line = emulator.currentLine()
  return (
    <footer className="flex h-7 shrink-0 items-center gap-4 border-t px-3 font-mono text-[11.5px] text-muted-foreground tabular-nums">
      <span>{emulator.message || ' '}</span>
      <span className="ml-auto">
        PC {m.pc}
        {line !== null && ` · line ${line + 1}`}
      </span>
      <span>{m.cycles.toLocaleString('en-US')} cycles</span>
      <span title="Measured speed">
        {emulator.running ? `${Math.round(emulator.measuredIps).toLocaleString('en-US')}/s` : formatSpeed(speed)}
      </span>
      {lint && <span>{emulator.program ? `${emulator.program.words.length}/1024 words` : ''}</span>}
    </footer>
  )
}

// ---------------------------------------------------------------- device panes

function DevicesPane({ phone = false }: { phone?: boolean }) {
  const style = useApp((s) => s.settings.screenStyle)
  return (
    <div
      className={cn('flex h-full min-h-0 flex-col gap-3', phone ? 'p-3' : 'p-4')}
      onPointerDown={() => {
        // Clicking the devices hands the keyboard to the controller.
        const active = document.activeElement as HTMLElement | null
        if (active?.closest('.cm-editor')) active.blur()
      }}
    >
      <Screen style={style} className="min-h-0 flex-1" />
      <div className={cn('grid shrink-0 gap-2', phone ? 'h-12 grid-cols-[1fr_auto]' : 'h-14 grid-cols-[1fr_auto]')}>
        <CharDisplay />
        <NumberDisplay className="w-24 md:w-28" />
      </div>
      <Controller className={cn('shrink-0', phone ? 'px-1 pt-1 pb-2' : 'px-2')} size={phone ? 'lg' : 'md'} />
    </div>
  )
}

function StatePane() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto p-4">
      <CpuPanel />
      <StackPanel />
      <RamPanel />
      <PortLogPanel />
    </div>
  )
}

// ---------------------------------------------------------------- editor pane

function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 p-8 text-center">
      <div className="flex flex-col gap-2">
        <h1 className="text-lg font-semibold">Write a program for BatPU-2</h1>
        <p className="max-w-sm text-sm text-muted-foreground">Start from an example, open a file, or drop an .as or .mc file anywhere on this page.</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {EXAMPLES.slice(0, 4).map((ex) => (
          <Button key={ex.id} variant="outline" onClick={() => openExample(ex.name, ex.source, ex.speed)}>
            {ex.name}
          </Button>
        ))}
        <Button variant="ghost" onClick={pickFiles}>
          Open a file…
        </Button>
      </div>
    </div>
  )
}

function useExecLine(): { line: number; kind: ExecKind } | null {
  useEmulatorThrottled(50)
  const s = emulator.status
  if (s === 'empty' || s === 'ready') {
    // Show where it will start only after a reset/step, not on a fresh load.
    if (s === 'ready' && emulator.machine.cycles === 0) return null
  }
  const line = emulator.currentLine()
  if (line === null) return null
  const kind: ExecKind = s === 'running' ? 'running' : s === 'fault' ? 'fault' : s === 'halted' ? 'halted' : 'paused'
  return { line, kind }
}

function EditorPane({ handle }: { handle: React.RefObject<EditorHandle | null> }) {
  const program = useApp(currentProgram)
  const updateSource = useApp((s) => s.updateSource)
  const setBreakpoints = useApp((s) => s.setBreakpoints)
  const setLint = useApp((s) => s.setLint)
  const follow = useApp((s) => s.settings.follow)
  const execLine = useExecLine()
  const latest = useCallback(() => useApp.getState().lint, [])
  const onLint = useCallback((r: AssembleResult) => setLint(r), [setLint])

  if (!program) return <EmptyState />
  const jump = (d: Diagnostic) => handle.current?.goToLine(d.line, d.from, d.to)
  return (
    <div className="flex h-full min-h-0 flex-col">
      <RunBanner onJump={(l) => handle.current?.goToLine(l)} />
      <div className="min-h-0 flex-1" data-testid="editor">
        <Suspense fallback={<EditorLoading />}>
          <Editor
            programId={program.id}
            source={program.source}
            breakpoints={program.breakpoints}
            readOnly={false}
            execLine={execLine}
            follow={follow}
            latest={latest}
            onChange={(s) => updateSource(program.id, s)}
            onLint={onLint}
            onAssemble={() => assembleAndLoad()}
            onBreakpointsChange={(lines) => {
              setBreakpoints(program.id, lines)
              syncBreakpoints()
            }}
            handleRef={handle}
          />
        </Suspense>
      </div>
      <Problems onJump={jump} />
    </div>
  )
}

// ---------------------------------------------------------------- global keys

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  return !!el?.closest?.('input, textarea, select, [contenteditable="true"], .cm-editor, [role="menu"], [role="dialog"]')
}

function useGlobalKeys() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key === 'Enter') {
        e.preventDefault()
        if (e.shiftKey) emulator.reset()
        else if (emulator.status === 'empty') {
          if (assembleAndLoad({ quiet: true })) emulator.run()
        } else emulator.toggleRun()
        return
      }
      if ((mod && e.key.toLowerCase() === 's') || e.key === 'F5') {
        e.preventDefault()
        assembleAndLoad()
        return
      }
      if (e.key === 'F10') {
        e.preventDefault()
        emulator.step()
        return
      }
      if (e.key === 'F8') {
        e.preventDefault()
        emulator.stepOverCall()
        return
      }
      if (mod || e.altKey || isTyping(e.target)) return
      if (emulator.setKey(e.code, true)) e.preventDefault()
    }
    const up = (e: KeyboardEvent) => {
      emulator.setKey(e.code, false)
    }
    const blur = () => emulator.releaseAll()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    document.addEventListener('focusin', (e) => {
      if (isTyping(e.target)) emulator.releaseAll()
    })
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])
}

function useDropFiles() {
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      if (e.dataTransfer?.files.length) void openFiles(e.dataTransfer.files)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [])
  return dragging
}

// ---------------------------------------------------------------- page

export function IdePage() {
  const handle = useRef<EditorHandle | null>(null)
  const desktop = useMediaQuery('(min-width: 768px)')
  const settings = useApp((s) => s.settings)
  useGlobalKeys()
  const dragging = useDropFiles()

  // Settings that the emulator follows.
  useEffect(() => emulator.setSpeed(settings.speed), [settings.speed])
  useEffect(() => emulator.setFaultPolicy(settings.faultPolicy), [settings.faultPolicy])
  useEffect(() => emulator.setRngSeed(settings.rngSeed), [settings.rngSeed])

  const header = useMemo(
    () => (
      <AppHeader>
        <ProgramMenu />
      </AppHeader>
    ),
    [],
  )

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      {header}
      {desktop ? (
        <>
          <div className="flex h-12 shrink-0 items-center gap-3 border-b px-3">
            <RunControls />
            <div className="mx-1 h-5 w-px bg-border" />
            <SpeedControl />
            <div className="ml-auto flex items-center gap-2">
              <StatusPill />
              <SettingsPopover />
            </div>
          </div>
          <main className="min-h-0 flex-1">
            <ResizablePanelGroup orientation="horizontal" id="ide-columns">
              <ResizablePanel id="editor" defaultSize="44%" minSize="25%">
                <EditorPane handle={handle} />
              </ResizablePanel>
              <ResizableHandle withHandle />
              <ResizablePanel id="devices" defaultSize="32%" minSize="20%" className="bg-muted/30">
                <DevicesPane />
              </ResizablePanel>
              <ResizableHandle withHandle />
              <ResizablePanel id="state" defaultSize="24%" minSize="16%">
                <StatePane />
              </ResizablePanel>
            </ResizablePanelGroup>
          </main>
          <StatusBar />
        </>
      ) : (
        <PhoneLayout handle={handle} />
      )}
      {dragging && (
        <div className="pointer-events-none fixed inset-3 z-50 flex items-center justify-center rounded-3xl border-2 border-dashed border-lamp-on bg-background/85 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 text-center">
            <FileUp className="size-8 text-lamp-on" />
            <p className="font-medium">Drop .as or .mc files to open them</p>
          </div>
        </div>
      )}
    </div>
  )
}

function PhoneLayout({ handle }: { handle: React.RefObject<EditorHandle | null> }) {
  const [chosen, setTab] = useState('run')
  const program = useApp(currentProgram)
  // Without a program, the Code tab holds the way to start one.
  const tab = program ? chosen : 'code'
  return (
    <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="min-h-0 flex-1 gap-0">
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <TabsList className="w-full">
          <TabsTrigger value="code">Code</TabsTrigger>
          <TabsTrigger value="run">Run</TabsTrigger>
          <TabsTrigger value="state">State</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="code" className="min-h-0" keepMounted>
        <EditorPane handle={handle} />
      </TabsContent>
      <TabsContent value="run" className="min-h-0">
        <DevicesPane phone />
      </TabsContent>
      <TabsContent value="state" className="min-h-0">
        <StatePane />
      </TabsContent>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <RunControls compact />
        <div className="flex items-center gap-1">
          <StatusPill className="max-[380px]:hidden" />
          <SettingsPopover withSpeed />
        </div>
      </div>
    </Tabs>
  )
}
