// The example programs offered in the editor. Each is a plain BatPU-2
// assembly file in this folder, imported as text.

import bounce from './bounce.as?raw'
import counter from './counter.as?raw'
import hello from './hello.as?raw'
import life from './life.as?raw'
import shapes from './shapes.as?raw'
import showpiece from './showpiece.as?raw'
import snake from './snake.as?raw'

export interface Example {
  id: string
  name: string
  description: string
  source: string
  /** The speed (instructions per second) it is meant to be watched at. */
  speed: number
}

export const EXAMPLES: Example[] = [
  {
    id: 'hello',
    name: 'Hello world',
    description: 'Writes HELLOWORLD on the character display.',
    source: hello,
    speed: 1000,
  },
  {
    id: 'counter',
    name: 'Counter',
    description: 'Counts from 0 to 255 on the number display; A and B switch between signed and unsigned.',
    source: counter,
    speed: 1000,
  },
  {
    id: 'shapes',
    name: 'Shapes',
    description: 'Draws a border, a filled circle and a diagonal line using subroutines.',
    source: shapes,
    speed: 10000,
  },
  {
    id: 'bounce',
    name: 'Bounce',
    description: 'Bounces a ball around the screen and counts the bounces.',
    source: bounce,
    speed: 5000,
  },
  {
    id: 'snake',
    name: 'Snake',
    description: 'Snake steered with the arrows; Start begins a new game after a crash.',
    source: snake,
    speed: 5000,
  },
  {
    id: 'life',
    name: 'Game of Life',
    description: "Conway's Game of Life on a wrapping 32 x 32 board; A fills it with random cells.",
    source: life,
    speed: 100000,
  },
  {
    id: 'pong',
    name: 'Pong',
    description: 'Pong against a computer paddle, played with Up and Down.',
    source: showpiece,
    speed: 20000,
  },
]
