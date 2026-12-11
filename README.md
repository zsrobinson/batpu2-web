# BatPU-2 Web

An editor and emulator for [BatPU-2](https://github.com/mattbatwings/BatPU-2), the redstone CPU mattbatwings built in Minecraft, that runs in the browser. Write assembly with highlighting, completions and inline errors, then run it on the emulated CPU with the 32×32 lamp screen, character display, number display, controller and random number generator. You can debug with breakpoints and stepping, and export the program as `.mc` machine code or as a WorldEdit `.schem` to paste into the world.

It does what [Batpu2-VM](https://github.com/AdoHTQ/Batpu2-VM) by AdoHTQ does, without installing anything.

It runs at https://batpu2.zsrobinson.com. BatPU-2 Web is a fan-made tool and isn't part of mattbatwings' project.

## Features

- **Editor** (CodeMirror 6)
  - BatPU-2 highlighting, completions, and hover docs for every instruction, port and condition (hovering a register shows its live value)
  - Go to label (F12 or Ctrl/⌘-click), lint as you type, a problems list, an instruction-address gutter, breakpoints, and the executing line
- **Assembler**
  - Matches mattbatwings' `assembler.py` bit for bit on every program it accepts
  - Reports every error with its line and columns
- **CPU**
  - Follows Batpu2-VM's semantics: flags, ports, the double-buffered screen with (0, 0) at the bottom left, the displays and the controller
  - Buffers A, B, Select and Start the way the Minecraft build's latches do: a press stays on until the program reads port 255. The D-pad reads only while held, like the build's pressure plates. A run setting turns the buffering off to match Batpu2-VM
  - Runs from 0.1 to 100,000 instructions per second or as fast as the browser can, with presets that imitate the real hardware
  - Where the VM crashes (call stack overflow, RET on an empty stack, a bad character code, a full character buffer), it pauses and explains
- **Debugging**
  - Run, pause, step, step over calls and reset
  - Registers, flags, RAM (editable while paused), the call stack and a port I/O log, in decimal, hex or binary, with changed values highlighted
- **Files**
  - Programs are kept in the browser and autosaved
  - Open `.as` and `.mc` files with the picker or by dropping them anywhere (`.mc` files open as a disassembly)
  - Download `.as`, `.mc` and `.schem`, or share a link that carries the program in the URL
- **Devices**: laid out like the I/O unit of the build in Minecraft
  - The character display (3×5 lamps per character) and number display sit above the 32×32 screen, with an NES-style controller below
  - Lamp colours are measured from footage of the real CPU and drawn by BatPU-2 Web (no Minecraft textures); a flat style is in the run settings
- **Examples**: mattbatwings' nine programs (Tetris, 2048, Game of Life and more), fetched from his repository when you open them, each at a speed that suits it. A first visit opens his Hello world.
- **Pages**: an ISA reference, keyboard shortcuts, and a guide to running the program in Minecraft
- **Layout**: an IDE layout on desktop and Code / Run / State tabs with a thumb-sized controller on phones, in light and dark

## Development

Requires Node 22 or later. The differential tests also need Python 3, Git and network access.

```sh
npm install
npm run dev          # http://localhost:5173
npm run build        # typecheck and build to dist/
npm run typecheck
npm run lint
npm run test:unit    # CPU, assembler, test programs (tests/fixtures), share links
npm run test:diff    # differential tests (see below)
npm run test:e2e     # Playwright on the built app: Chromium, Firefox, phone
PLAYWRIGHT_BASE_URL=https://batpu2.zsrobinson.com npm run test:e2e   # the same tests against a deployed site
npm run shots        # screenshots of every view (needs `npm run preview` on :4173)
```

### Differential tests

`npm run test:diff` checks BatPU-2 Web against the reference implementations:

- **Assembler**: clones mattbatwings/BatPU-2 into a temp directory. For every `programs/*.as`, the output must equal the repository's `.mc` and what `assembler.py` produces. Several thousand random valid and mutated programs must be accepted or rejected exactly as `assembler.py` does, with identical output.
- **CPU**: compares the CPU with `tests/reference/batpu_vm_ref.py`, an independent interpreter transcribed from Batpu2-VM's `Main.cs` and `Display.cs`, after every instruction. It runs random programs and mattbatwings' programs with scripted controller input and a fixed random stream.
- **Schematic**: installs `mcschematic` in a temp venv, builds schematics with `schematic.py`, and compares the decoded NBT block by block.

`e2e/examples.spec.ts` opens every example (mattbatwings' programs, fetched from GitHub) and runs each at its suggested speed. It checks that nothing faults or logs an error and that the devices change. Interactive programs must read real key presses from port 255, and a deterministic replay must show that holding a button changes what the program does.

The clone and venv are cached in `$TMPDIR/batpu2-test-cache` (or `BATPU2_TEST_CACHE`).

## Deploying

`wrangler.jsonc` describes a Cloudflare Worker named `batpu2` that serves `dist/` as static assets with single-page-app routing. `npm run deploy` builds and runs `wrangler deploy`.

## Credits

- BatPU-2, its instruction set, `assembler.py` and `schematic.py` are by [mattbatwings](https://github.com/mattbatwings/BatPU-2). That repository has no license, so none of its code or programs are included here: BatPU-2 Web has its own assembler and schematic writer, and fetches his example programs at runtime. The tests clone his repository at test time.
- The emulator's behaviour follows [Batpu2-VM](https://github.com/AdoHTQ/Batpu2-VM) by AdoHTQ (MIT).

## License

MIT. See [LICENSE](LICENSE).
