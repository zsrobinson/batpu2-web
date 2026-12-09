// Conway's Game of Life on the whole 32 x 32 screen, forever.
//
// Rules: a live cell with 2 or 3 live neighbours stays alive, a dead cell
// with exactly 3 comes alive, every other cell dies or stays dead. The edges
// wrap around, so a glider leaving the bottom comes back at the top.
//
// Controls: A replaces the board with random cells.
//
// How it works
// The screen buffer itself holds the board: one pixel per cell. A new
// generation is written over the old one a row at a time, so the program
// keeps copies of the old rows it still needs in RAM, one byte per cell:
// the row below (prev), the row itself (cur) and the row above (next).
// Row 0 is also saved separately, because the top row needs the old row 0
// as its upper neighbour after row 0 has been overwritten.
//
// For each row it first adds up each column of three cells (prev + cur +
// next), then sums three neighbouring column totals to get the 3 x 3 total
// around a cell, which includes the cell itself:
//   total 3: the cell is alive next generation (3 neighbours, or 2 plus itself)
//   total 4: the cell keeps its state (alive with 3 neighbours survives,
//            dead with 4 neighbours stays dead)
//   anything else: the cell is dead.

define IO 248               // r15 = 248 reaches every port with an offset
define SET_X -8             // pixel_x
define SET_Y -7             // pixel_y
define DRAW -6              // draw_pixel
define ERASE -5             // clear_pixel
define PEEK -4              // load_pixel
define SHOW -3              // buffer_screen
define CLEAR_SCREEN -2      // clear_screen_buffer
define RANDOM 6             // rng
define BUTTONS 7            // controller_input
define A_BUTTON 32

// RAM layout
define ROW_A 0              // three 32-byte row buffers that take turns as
define ROW_B 32             // prev, cur and next
define ROW_C 64
define ROW0_COPY 96         // the old row 0, for the top row
define COLSUM 128           // column totals: COLSUM + 1 + x for x = 0..31,
define COLSUM_X0 129        // plus copies at both ends for wrapping:
define COLSUM_X31 160       //   COLSUM + 0  = column 31 (left of column 0)
define COLSUM_END 161       //   COLSUM + 33 = column 0 (right of column 31)

// Registers
//   r1  y of the row being computed    r3  prev row buffer
//   r2  x                              r4  cur row buffer
//   r14 the constant 32                r5  next row buffer
//   r15 port base (IO)                 r6-r13 scratch

    LDI r15 IO
    LDI r14 32

// The starting pattern: a glider in the top left, a blinker in the top right
// and an R-pentomino near the bottom that grows into a mess.
    STR r15 r0 CLEAR_SCREEN
    LDI r1 2                // glider (moves down and to the right)
    LDI r2 29
    CAL .cell
    LDI r1 3
    LDI r2 28
    CAL .cell
    LDI r1 1
    LDI r2 27
    CAL .cell
    LDI r1 2
    CAL .cell
    LDI r1 3
    CAL .cell
    LDI r1 24               // blinker (flips between a row and a column)
    LDI r2 28
    CAL .cell
    LDI r1 25
    CAL .cell
    LDI r1 26
    CAL .cell
    LDI r1 17               // R-pentomino
    LDI r2 10
    CAL .cell
    LDI r1 18
    CAL .cell
    LDI r1 16
    LDI r2 9
    CAL .cell
    LDI r1 17
    CAL .cell
    LDI r2 8
    CAL .cell
    STR r15 r0 SHOW

.generation
    // Read the old rows 31 and 0, and save a second copy of row 0.
    LDI r6 31
    LDI r7 ROW_A
    CAL .read_row
    LDI r6 0
    LDI r7 ROW_B
    CAL .read_row
    LDI r6 0
    LDI r7 ROW0_COPY
    CAL .read_row
    LDI r3 ROW_A            // prev = row 31 (wrapping)
    LDI r4 ROW_B            // cur = row 0
    LDI r5 ROW_C            // next = still to be read
    LDI r1 0

.row
    // Fetch the row above. The top row's upper neighbour is the saved row 0.
    LDI r6 31
    CMP r1 r6
    BRH ne .read_next
    LDI r5 ROW0_COPY
    JMP .column_sums
.read_next
    MOV r1 r6
    INC r6
    MOV r5 r7
    CAL .read_row

    // COLSUM + 1 + x = prev[x] + cur[x] + next[x]
.column_sums
    LDI r2 0
.sum_loop
    ADD r3 r2 r6
    LOD r6 r7               // prev[x]
    ADD r4 r2 r6
    LOD r6 r8               // cur[x]
    ADD r7 r8 r7
    ADD r5 r2 r6
    LOD r6 r8               // next[x]
    ADD r7 r8 r7
    LDI r6 COLSUM_X0
    ADD r6 r2 r6
    STR r6 r7
    INC r2
    CMP r2 r14
    BRH lt .sum_loop
    LDI r6 COLSUM_X31       // wrap: column 31 also goes left of column 0...
    LOD r6 r7
    LDI r6 COLSUM
    STR r6 r7
    LDI r6 COLSUM_X0        // ...and column 0 right of column 31
    LOD r6 r7
    LDI r6 COLSUM_END
    STR r6 r7

    // Write the new row into the screen buffer.
    STR r15 r1 SET_Y
    LDI r2 0
    LDI r6 COLSUM           // r6 points at the column left of x
.cell_loop
    LOD r6 r7 0             // r7 = 3 x 3 total around (x, y)
    LOD r6 r8 1
    ADD r7 r8 r7
    LOD r6 r8 2
    ADD r7 r8 r7
    STR r15 r2 SET_X
    ADI r7 -3
    BRH zero .alive         // total 3
    ADI r7 -1
    BRH notzero .dead       // not 4 either
    ADD r4 r2 r8            // total 4: keep the old state
    LOD r8 r8
    CMP r8 r0
    BRH notzero .alive
.dead
    STR r15 r0 ERASE
    JMP .cell_next
.alive
    STR r15 r0 DRAW
.cell_next
    INC r6
    INC r2
    CMP r2 r14
    BRH lt .cell_loop

    // Slide the window up a row: cur becomes prev, next becomes cur, and
    // the old prev buffer is free for the next row up.
    MOV r3 r6
    MOV r4 r3
    MOV r5 r4
    MOV r6 r5
    INC r1
    CMP r1 r14
    BRH lt .row

    STR r15 r0 SHOW         // show the new generation

    LOD r15 r6 BUTTONS
    LDI r7 A_BUTTON
    AND r6 r7 r0
    BRH zero .generation
    CAL .random_board
    JMP .generation

// cell: makes (r1, r2) alive in the screen buffer.
.cell
    STR r15 r1 SET_X
    STR r15 r2 SET_Y
    STR r15 r0 DRAW
    RET

// read_row: copies row r6 of the screen buffer into RAM at r7..r7+31, one
// byte (0 or 1) per cell. Changes r7, r8, r9.
.read_row
    STR r15 r6 SET_Y
    LDI r8 0
.read_loop
    STR r15 r8 SET_X
    LOD r15 r9 PEEK
    STR r7 r9
    INC r7
    INC r8
    CMP r8 r14
    BRH lt .read_loop
    RET

// random_board: fills the screen buffer with random cells, about one in
// four alive, and shows it. Changes r1, r2, r6, r7.
.random_board
    LDI r7 3
    LDI r2 0
.random_row
    STR r15 r2 SET_Y
    LDI r1 0
.random_cell
    STR r15 r1 SET_X
    STR r15 r0 ERASE
    LOD r15 r6 RANDOM
    AND r6 r7 r0            // the low two bits are both 0 one time in four
    BRH notzero .random_next
    STR r15 r0 DRAW
.random_next
    INC r1
    CMP r1 r14
    BRH lt .random_cell
    INC r2
    CMP r2 r14
    BRH lt .random_row
    STR r15 r0 SHOW
    RET
