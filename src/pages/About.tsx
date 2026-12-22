import { H2, Page } from './Reference'

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} className="font-medium underline underline-offset-2 hover:text-redstone">
    {children}
  </a>
)

export function AboutPage() {
  return (
    <Page title="About BatPU-2 Web">
      <section className="max-w-prose text-sm leading-relaxed">
        <p>
          BatPU-2 is the 8-bit redstone CPU mattbatwings built in Minecraft. BatPU-2 Web is an editor and emulator for it that runs in the
          browser: write BatPU-2 assembly, assemble it the same way his assembler.py does, run and debug it with the screen, character display,
          number display, controller and random number generator, and export the schematic you paste into the world.
        </p>
        <p className="mt-3">
          It is a fan-made tool, not part of mattbatwings’ project. Questions about the CPU itself belong with{' '}
          <A href="https://github.com/mattbatwings/BatPU-2">BatPU-2</A>.
        </p>
      </section>
      <section className="max-w-prose text-sm leading-relaxed">
        <H2 id="credits">Credits</H2>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            BatPU-2, its instruction set, assembler and schematic tools are by mattbatwings:{' '}
            <A href="https://github.com/mattbatwings/BatPU-2">github.com/mattbatwings/BatPU-2</A>. The example programs are his and his
            contributors’, fetched from that repository when you open them, not copied here. The device panel follows the layout of his build.
          </li>
          <li>
            The emulator’s behaviour follows Batpu2-VM by AdoHTQ: <A href="https://github.com/AdoHTQ/Batpu2-VM">github.com/AdoHTQ/Batpu2-VM</A> (MIT
            license).
          </li>
          <li>Built with React, CodeMirror, shadcn/ui and the Geist typefaces.</li>
        </ul>
      </section>
      <section className="max-w-prose text-sm leading-relaxed">
        <H2 id="differences">Where it differs from Batpu2-VM</H2>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            Where the VM crashes (a 17th nested CAL, RET with an empty stack, a character code above 29, an 11th character), BatPU-2 Web pauses on the
            instruction and explains. Resume continues the way the hardware would. In the run settings you can turn these into warnings.
          </li>
          <li>Reset clears everything, including the flags and the displays.</li>
          <li>HLT leaves the program counter on the HLT so you can see where it stopped.</li>
          <li>
            The assembler rejects three things assembler.py lets through: a line that starts with something other than an instruction, defining an
            instruction name, and programs longer than 1024 instructions.
          </li>
        </ul>
      </section>
      <section className="max-w-prose text-sm leading-relaxed">
        <H2 id="privacy">Your programs</H2>
        <p>
          Programs are saved in this browser’s local storage and never sent anywhere. A share link carries the whole program, compressed, in the
          part of the address after the #, which browsers don’t send to the server.
        </p>
        <p className="mt-3">
          PostHog counts visits for this site, without cookies and without saving anything in this browser. The counts cover things like which
          pages are opened, where people click and what kind of browser they use, never your programs, your share links or what you type. To count
          you once a day, PostHog turns your IP address and browser details into an ID that changes every day. It doesn’t keep the address.
        </p>
      </section>
    </Page>
  )
}
