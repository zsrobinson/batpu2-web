// Draws a border, a filled circle and a diagonal line, using subroutines.
//
// The screen is 32 x 32 with (0, 0) at the bottom left. Drawing goes into a
// screen buffer; a store to buffer_screen shows it all at once.
//
// Every port sits between 240 and 255, so with r15 = 248 one LOD/STR with an
// offset of -8..7 reaches any of them. The defines below name those offsets.

define IO 248
define SET_X -8             // pixel_x
define SET_Y -7             // pixel_y
define DRAW -6              // draw_pixel
define ERASE -5             // clear_pixel
define PEEK -4              // load_pixel
define SHOW -3              // buffer_screen

define CENTER 16            // circle centre (both x and y)
define FIRST 7              // CENTER - 9: the circle's bounding box...
define PAST 26              // ...is FIRST <= x, y < PAST
define LIMIT 91             // inside when dx*dx + dy*dy < 91 (radius 9, plus 9 for a rounder edge)

    LDI r15 IO

// 1. A table of squares in RAM: mem[n] = n * n for n = 0..15. There is no
//    multiply instruction, but (n+1)^2 = n^2 + (2n + 1), so we keep adding
//    the next odd number.
    LDI r1 0                // n
    LDI r2 0                // n * n
    LDI r3 1                // 2n + 1
    LDI r4 16
.squares
    STR r1 r2               // mem[n] = n * n
    ADD r2 r3 r2
    ADI r3 2
    INC r1
    CMP r1 r4
    BRH lt .squares

// 2. The border: two horizontal and two vertical lines.
    LDI r2 0
    CAL .hline
    LDI r2 31
    CAL .hline
    LDI r1 0
    CAL .vline
    LDI r1 31
    CAL .vline

// 3. A filled circle: light every pixel whose squared distance from the
//    centre is under LIMIT.
    LDI r2 FIRST            // r2 = y
.circle_row
    LDI r1 FIRST            // r1 = x
.circle_col
    LDI r4 CENTER
    SUB r1 r4 r5            // r5 = x - CENTER
    BRH carry .dx_done      // carry set means x >= CENTER: already positive
    NEG r5 r5               // otherwise flip the sign to get |x - CENTER|
.dx_done
    SUB r2 r4 r6            // r6 = |y - CENTER| the same way
    BRH carry .dy_done
    NEG r6 r6
.dy_done
    LOD r5 r5               // r5 = dx * dx, looked up in the table
    LOD r6 r6               // r6 = dy * dy
    ADD r5 r6 r5
    LDI r4 LIMIT
    CMP r5 r4
    BRH ge .circle_next     // too far from the centre: skip
    CAL .plot
.circle_next
    LDI r4 PAST
    INC r1
    CMP r1 r4
    BRH lt .circle_col
    INC r2
    CMP r2 r4
    BRH lt .circle_row

// 4. A diagonal from (1, 1) to (30, 30) that flips each pixel: it shows up
//    lit outside the circle and dark where it crosses it.
    LDI r1 1
    LDI r4 31
.diagonal
    MOV r1 r2               // y = x
    CAL .toggle
    INC r1
    CMP r1 r4
    BRH lt .diagonal

    STR r15 r0 SHOW         // show the finished picture
    HLT

// plot: lights the pixel at (r1, r2).
.plot
    STR r15 r1 SET_X
    STR r15 r2 SET_Y
    STR r15 r0 DRAW
    RET

// toggle: flips the pixel at (r1, r2). Changes r5.
.toggle
    STR r15 r1 SET_X
    STR r15 r2 SET_Y
    LOD r15 r5 PEEK         // 1 if the pixel is on, 0 if off
    CMP r5 r0
    BRH zero .toggle_on
    STR r15 r0 ERASE
    RET
.toggle_on
    STR r15 r0 DRAW
    RET

// hline: a full-width horizontal line at y = r2. Changes r1 and r5.
.hline
    LDI r1 0
    LDI r5 32
.hline_loop
    CAL .plot
    INC r1
    CMP r1 r5
    BRH lt .hline_loop
    RET

// vline: a full-height vertical line at x = r1. Changes r2 and r5.
.vline
    LDI r2 0
    LDI r5 32
.vline_loop
    CAL .plot
    INC r2
    CMP r2 r5
    BRH lt .vline_loop
    RET
