import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { downloadSchem } from '@/lib/actions'
import { linkClick } from '@/lib/router'
import { currentProgram, useApp } from '@/lib/store'
import { H2, Page } from './Reference'

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} className="font-medium underline underline-offset-2 hover:text-redstone">
    {children}
  </a>
)

const Cmd = ({ children }: { children: string }) => (
  <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[13px]">{children}</code>
)

export function MinecraftPage() {
  const program = useApp(currentProgram)
  const name = (program?.name ?? 'program').replace(/[^\w.-]+/g, '_')
  return (
    <Page
      title="Run it in Minecraft"
      toc={[
        { id: 'export', label: 'Export' },
        { id: 'setup', label: 'What you need' },
        { id: 'paste', label: 'Paste the program' },
        { id: 'speed', label: 'Make it faster' },
      ]}
    >
      <section className="max-w-prose">
        <H2 id="export">Export the program</H2>
        <p className="text-sm leading-relaxed">
          BatPU-2 Web writes a WorldEdit schematic of the CPU’s instruction memory, laid out block for block like mattbatwings’ own schematic.py: a
          repeater for each 1 bit and purple wool for each 0. Pasting it also resets the program counter, call stack, flags, data memory and
          registers.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={downloadSchem} disabled={!program} data-testid="guide-download-schem">
            <Download /> Download {name}.schem
          </Button>
          {!program && <span className="text-sm text-muted-foreground">Open a program in the editor first.</span>}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          The schematic is the same file you get from the program menu, under Download.{' '}
          <a href="/" onClick={linkClick} className="underline underline-offset-2">
            Back to the editor
          </a>
        </p>
      </section>

      <section className="max-w-prose">
        <H2 id="setup">What you need</H2>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed">
          <li>Minecraft Java Edition 1.18.2 with Fabric.</li>
          <li>
            The <A href="https://www.curseforge.com/minecraft/mc-mods/worldedit">WorldEdit</A> and{' '}
            <A href="https://modrinth.com/mod/redstone-tools">Redstone Tools</A> mods.
          </li>
          <li>
            The BatPU-2 world, from mattbatwings’ <A href="https://www.planetminecraft.com/project/new-redstone-computer/">world download</A>.
          </li>
        </ul>
      </section>

      <section className="max-w-prose">
        <H2 id="paste">Paste the program</H2>
        <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm leading-relaxed marker:text-muted-foreground">
          <li>
            Put <Cmd>{`${name}.schem`}</Cmd> in <Cmd>.minecraft/config/worldedit/schematics</Cmd>.
          </li>
          <li>
            Open the world and go to <Cmd>190.5 154 -0.5</Cmd> (<Kbd>F3</Kbd> shows your coordinates). You should be on a light gray wool block with
            two repeaters coming out of it.
          </li>
          <li>
            Run <Cmd>{`//schem load ${name}`}</Cmd>, then <Cmd>//paste -as</Cmd>, then <Cmd>//update</Cmd>.
          </li>
          <li>Go to the input controller and press Run Program.</li>
        </ol>
        <p className="mt-4 text-sm text-muted-foreground">
          These steps follow the README in <A href="https://github.com/mattbatwings/BatPU-2">mattbatwings/BatPU-2</A>; check it for anything that has
          changed since.
        </p>
      </section>

      <section className="max-w-prose">
        <H2 id="speed">Make it faster</H2>
        <p className="text-sm leading-relaxed">
          In vanilla Minecraft the CPU runs one instruction every 10 seconds (0.1 per second). Two ways to speed it up:
        </p>
        <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed">
          <li>
            <A href="https://www.curseforge.com/minecraft/mc-mods/carpet">Carpet</A>: <Cmd>/tick rate 500</Cmd> runs the game 25 times faster, about 2.5
            instructions per second.
          </li>
          <li>
            <A href="https://github.com/MCHPR/MCHPRS/releases">MCHPRS</A>, a server built for fast redstone: select the whole computer, copy it with{' '}
            <Cmd>//minsel</Cmd>, <Cmd>//copy</Cmd> and <Cmd>//schem save</Cmd>, load it on the server and paste it, then set the speed with{' '}
            <Cmd>/rtps</Cmd> (or <Cmd>/rtps unlimited</Cmd>).
          </li>
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">
          The editor’s speed presets imitate these rates so you can see how a program will feel. The MCHPRS one is a rough estimate.
        </p>
      </section>
    </Page>
  )
}
