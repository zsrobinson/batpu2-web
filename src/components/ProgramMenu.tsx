import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  Link2,
  Pencil,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { EXAMPLES } from '@/examples'
import {
  UPSTREAM_EXAMPLES,
  assembleAndLoad,
  copyShareLink,
  downloadMc,
  downloadSchem,
  downloadSource,
  newProgram,
  openExample,
  openUpstreamExample,
  pickFiles,
} from '@/lib/actions'
import { emulator } from '@/lib/emulator'
import { currentProgram, useApp } from '@/lib/store'

function relativeTime(t: number): string {
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}

export function ProgramMenu() {
  const programs = useApp((s) => s.programs)
  const program = useApp(currentProgram)
  const openProgram = useApp((s) => s.openProgram)
  const renameProgram = useApp((s) => s.renameProgram)
  const duplicateProgram = useApp((s) => s.duplicateProgram)
  const deleteProgram = useApp((s) => s.deleteProgram)
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (renaming) input.current?.select()
  }, [renaming])

  const switchTo = (id: string) => {
    openProgram(id)
    emulator.unload()
    queueMicrotask(() => assembleAndLoad({ quiet: true }))
  }

  if (renaming && program) {
    const commit = () => {
      renameProgram(program.id, draft)
      setRenaming(false)
    }
    return (
      <Input
        ref={input}
        aria-label="Program name"
        className="h-8 w-48 md:w-64"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setRenaming(false)
          e.stopPropagation()
        }}
        data-testid="rename-input"
      />
    )
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" className="min-w-0 max-w-[60vw] gap-1 px-2 md:max-w-xs" data-testid="program-menu" />
          }
        >
          <span className="truncate font-medium">{program?.name ?? 'No program'}</span>
          {program?.machineCode && <span className="rounded-md bg-muted px-1 font-mono text-[10px] text-muted-foreground">.mc</span>}
          <ChevronDown className="text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={newProgram}>
              <FilePlus2 /> New program
            </DropdownMenuItem>
            <DropdownMenuItem onClick={pickFiles}>
              <FolderOpen /> Open .as or .mc file…
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Sparkles /> Examples
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-72">
                {EXAMPLES.map((ex) => (
                  <DropdownMenuItem key={ex.id} onClick={() => openExample(ex.name, ex.source, ex.speed)} className="flex-col items-start gap-0">
                    <span>{ex.name}</span>
                    <span className="text-xs text-muted-foreground">{ex.description}</span>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                    From mattbatwings/BatPU-2, fetched from GitHub
                  </DropdownMenuLabel>
                  {UPSTREAM_EXAMPLES.map((ex) => (
                    <DropdownMenuItem key={ex.file} onClick={() => void openUpstreamExample(ex.file, ex.name, ex.speed)}>
                      {ex.name}
                      <DropdownMenuShortcut className="tracking-normal">{ex.note}</DropdownMenuShortcut>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </DropdownMenuGroup>
          {program && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem
                  onClick={() => {
                    setDraft(program.name)
                    setRenaming(true)
                  }}
                >
                  <Pencil /> Rename
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => duplicateProgram(program.id)}>
                  <Copy /> Duplicate
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void copyShareLink()}>
                  <Link2 /> Copy share link
                </DropdownMenuItem>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Download /> Download
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-64">
                    <DropdownMenuItem onClick={downloadSource} data-testid="download-as">
                      Assembly <DropdownMenuShortcut>.as</DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={downloadMc} data-testid="download-mc">
                      Machine code <DropdownMenuShortcut>.mc</DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={downloadSchem} data-testid="download-schem">
                      WorldEdit schematic <DropdownMenuShortcut>.schem</DropdownMenuShortcut>
                    </DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuItem variant="destructive" onClick={() => setConfirmDelete(true)}>
                  <Trash2 /> Delete…
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </>
          )}
          {programs.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup className="max-h-64 overflow-y-auto">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">In this browser</DropdownMenuLabel>
                {programs
                  .slice()
                  .sort((a, b) => b.updatedAt - a.updatedAt)
                  .map((p) => (
                    <DropdownMenuItem key={p.id} onClick={() => switchTo(p.id)}>
                      <Check className={p.id === program?.id ? '' : 'invisible'} />
                      <span className="truncate">{p.name}</span>
                      <DropdownMenuShortcut className="tracking-normal">{relativeTime(p.updatedAt)}</DropdownMenuShortcut>
                    </DropdownMenuItem>
                  ))}
              </DropdownMenuGroup>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{program?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              It’s removed from this browser. Download it first if you want to keep a copy.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (program) deleteProgram(program.id)
                emulator.unload()
                setConfirmDelete(false)
                queueMicrotask(() => assembleAndLoad({ quiet: true }))
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
