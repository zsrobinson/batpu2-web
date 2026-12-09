// Snake.
//
// Controls: the arrow keys steer (the snake can't turn straight back on
// itself), Start begins a new game after GAME OVER.
//
// Eat the dots to grow. Running into a wall or into yourself ends the game.
// The number display shows the score.
//
// How it works
// - The snake's segments are kept in RAM as a ring buffer: the x of segment
//   i at BODY_X + i, its y at BODY_Y + i. The head index moves forward as the
//   snake moves; the tail index follows it, except while the snake grows.
// - The screen buffer is never cleared during a game. Each step draws the new
//   head and erases the old tail, so the buffer always holds the snake and
//   the food, and reading a pixel back (load_pixel) tells whether a square is
//   free.
// - Between steps the program polls the controller, so a short tap of an
//   arrow is not missed.

define IO 248               // r15 = 248 reaches every port with an offset
define SET_X -8             // pixel_x
define SET_Y -7             // pixel_y
define DRAW -6              // draw_pixel
define ERASE -5             // clear_pixel
define PEEK -4              // load_pixel
define SHOW -3              // buffer_screen
define CLEAR_SCREEN -2      // clear_screen_buffer
define PUT_CHAR -1          // write_char
define SHOW_CHARS 0         // buffer_chars
define CLEAR_CHARS 1        // clear_chars_buffer
define SHOW_NUM 2           // show_number
define RANDOM 6             // rng
define BUTTONS 7            // controller_input

define START 128            // controller bits
define UP 8
define RIGHT 4
define DOWN 2
define LEFT 1

define BODY_X 0             // ring buffer of x coordinates (64 bytes)
define BODY_Y 64            // ring buffer of y coordinates (64 bytes)
define RING_MASK 63         // indexes wrap at 64
define MAX_LENGTH 56        // stop growing here so the ring never overflows
define GROWTH 2             // segments added per food
define NO_FOOD 255          // food x while no food is on the screen
define POLLS 90             // controller reads per step; sets the speed

// Registers
//   r1, r2  head x, y           r7, r8  food x, y
//   r3      direction moving    r9      score
//   r4      direction wanted    r10     segments still to grow
//   r5      head index          r11-r14 scratch
//   r6      tail index          r15     port base (IO)

    LDI r15 IO

.new_game
    STR r15 r0 CLEAR_CHARS  // blank the character display
    STR r15 r0 SHOW_CHARS
    STR r15 r0 CLEAR_SCREEN
    LDI r9 0
    STR r15 r9 SHOW_NUM
    LDI r10 0

    // Three segments at (8, 16), (9, 16), (10, 16), heading right.
    LDI r5 RING_MASK        // .push advances the head index first, so start one before 0
    LDI r6 0
    LDI r2 16
    LDI r1 8
    CAL .push
    LDI r1 9
    CAL .push
    LDI r1 10
    CAL .push
    LDI r3 RIGHT
    LDI r4 RIGHT
    CAL .place_food
    STR r15 r0 SHOW

// One step of the game.
.tick
    // Wait, reading the controller over and over and remembering the latest
    // allowed direction in r4.
    LDI r11 POLLS
.poll
    LOD r15 r12 BUTTONS
    LDI r13 UP
    CAL .try_turn
    LDI r13 RIGHT
    CAL .try_turn
    LDI r13 DOWN
    CAL .try_turn
    LDI r13 LEFT
    CAL .try_turn
    DEC r11
    BRH notzero .poll
    MOV r4 r3               // commit the turn

    // Move the head one square. y = 0 is the bottom row, so up is +1.
    LDI r13 UP
    CMP r3 r13
    BRH ne .not_up
    INC r2
    JMP .moved
.not_up
    LDI r13 RIGHT
    CMP r3 r13
    BRH ne .not_right
    INC r1
    JMP .moved
.not_right
    LDI r13 DOWN
    CMP r3 r13
    BRH ne .not_down
    DEC r2
    JMP .moved
.not_down
    DEC r1                  // left
.moved

    // Walls. Coordinates are unsigned, so stepping left from 0 gives 255:
    // a single "is it 32 or more?" check catches both edges.
    LDI r13 32
    CMP r1 r13
    BRH ge .game_over
    CMP r2 r13
    BRH ge .game_over

    // Food?
    CMP r1 r7
    BRH ne .no_food
    CMP r2 r8
    BRH ne .no_food
    INC r9                  // score a point
    STR r15 r9 SHOW_NUM
    STR r15 r1 SET_X        // erase the food so the body check below doesn't see it
    STR r15 r2 SET_Y
    STR r15 r0 ERASE
    LDI r7 NO_FOOD          // new food goes down after the head has moved
    SUB r5 r6 r13           // length - 1 = (head - tail) mod 64
    LDI r14 RING_MASK
    AND r13 r14 r13
    LDI r14 MAX_LENGTH
    CMP r13 r14
    BRH ge .no_food         // already long enough
    ADI r10 GROWTH
.no_food

    // Move the tail, unless the snake is growing.
    CMP r10 r0
    BRH zero .drop_tail
    DEC r10
    JMP .check_body
.drop_tail
    LOD r6 r11 BODY_X       // r11 = tail x
    MOV r6 r12
    ADI r12 BODY_Y
    LOD r12 r12             // r12 = tail y
    STR r15 r11 SET_X
    STR r15 r12 SET_Y
    STR r15 r0 ERASE
    INC r6
    LDI r13 RING_MASK
    AND r6 r13 r6

    // Running into the body? The tail has already moved out of the way, so
    // chasing your own tail is allowed.
.check_body
    STR r15 r1 SET_X
    STR r15 r2 SET_Y
    LOD r15 r11 PEEK
    CMP r11 r0
    BRH notzero .game_over

    CAL .push               // add the new head
    LDI r13 NO_FOOD
    CMP r7 r13
    BRH ne .step_done
    CAL .place_food
.step_done
    STR r15 r0 SHOW
    JMP .tick

.game_over
    STR r15 r0 CLEAR_CHARS
    LDI r11 "G"
    STR r15 r11 PUT_CHAR
    LDI r11 "A"
    STR r15 r11 PUT_CHAR
    LDI r11 "M"
    STR r15 r11 PUT_CHAR
    LDI r11 "E"
    STR r15 r11 PUT_CHAR
    LDI r11 " "
    STR r15 r11 PUT_CHAR
    LDI r11 "O"
    STR r15 r11 PUT_CHAR
    LDI r11 "V"
    STR r15 r11 PUT_CHAR
    LDI r11 "E"
    STR r15 r11 PUT_CHAR
    LDI r11 "R"
    STR r15 r11 PUT_CHAR
    STR r15 r0 SHOW_CHARS
    LDI r12 START
.wait_start
    LOD r15 r11 BUTTONS
    AND r11 r12 r0
    BRH zero .wait_start
    JMP .new_game

// push: makes (r1, r2) the new head and draws it. Changes r13.
.push
    INC r5
    LDI r13 RING_MASK
    AND r5 r13 r5
    STR r5 r1 BODY_X
    MOV r5 r13
    ADI r13 BODY_Y
    STR r13 r2
    STR r15 r1 SET_X
    STR r15 r2 SET_Y
    STR r15 r0 DRAW
    RET

// try_turn: if button r13 is held (in r12) and isn't the reverse of the
// direction we're moving (r3), it becomes the wanted direction (r4).
// Opposite buttons add up to 5 (right + left) or 10 (up + down), and no
// other pair does. Changes r14.
.try_turn
    AND r12 r13 r0
    BRH zero .try_done      // not held
    ADD r13 r3 r14
    ADI r14 -5
    BRH zero .try_done      // right <-> left
    ADI r14 -5
    BRH zero .try_done      // up <-> down
    MOV r13 r4
.try_done
    RET

// place_food: puts food on a random free square. Changes r11, r13.
.place_food
    LDI r13 31
.food_retry
    LOD r15 r7 RANDOM
    AND r7 r13 r7           // random 0..31
    LOD r15 r8 RANDOM
    AND r8 r13 r8
    STR r15 r7 SET_X
    STR r15 r8 SET_Y
    LOD r15 r11 PEEK
    CMP r11 r0
    BRH notzero .food_retry // that square is taken; try again
    STR r15 r0 DRAW
    RET
