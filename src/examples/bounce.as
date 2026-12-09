// A 2 x 2 ball bouncing around the screen, forever.
//
// Each frame clears the screen buffer, draws the ball, shows the buffer and
// moves the ball one pixel diagonally. When the next position would leave the
// screen, that direction flips. The number display counts the bounces.

define IO 248               // r15 = 248 reaches every port with an offset
define SET_X -8             // pixel_x
define SET_Y -7             // pixel_y
define DRAW -6              // draw_pixel
define SHOW -3              // buffer_screen
define CLEAR_SCREEN -2      // clear_screen_buffer
define SHOW_NUM 2           // show_number

define MAX 30               // the ball is 2 pixels wide, so its corner stays in 0..30
define DELAY 120            // busy-wait loop count per frame

    LDI r15 IO
    LDI r1 3                // r1 = x of the ball's bottom-left corner
    LDI r2 10               // r2 = y
    LDI r3 1                // r3 = x step: 1, or 255 which acts as -1
    LDI r4 1                // r4 = y step
    LDI r5 0                // r5 = bounce count
    STR r15 r5 SHOW_NUM

.frame
    // Draw the ball's four pixels into a cleared buffer, then show it.
    STR r15 r0 CLEAR_SCREEN
    MOV r1 r6               // r6 = x + 1
    INC r6
    MOV r2 r7               // r7 = y + 1
    INC r7
    STR r15 r1 SET_X
    STR r15 r2 SET_Y
    STR r15 r0 DRAW         // (x, y)
    STR r15 r7 SET_Y
    STR r15 r0 DRAW         // (x, y + 1)
    STR r15 r6 SET_X
    STR r15 r0 DRAW         // (x + 1, y + 1)
    STR r15 r2 SET_Y
    STR r15 r0 DRAW         // (x + 1, y)
    STR r15 r0 SHOW

    // Move along x. Adding 255 is the same as subtracting 1 in 8 bits, so
    // stepping left from 0 gives 255. That means one unsigned comparison
    // catches both edges: the new x is fine only if MAX >= new x.
    LDI r8 MAX
    ADD r1 r3 r6            // r6 = x + step
    CMP r8 r6
    BRH ge .x_done          // carry set: MAX >= new x, still on screen
    NEG r3 r3               // bounce: 1 becomes 255 and 255 becomes 1
    ADD r1 r3 r6
    INC r5
    STR r15 r5 SHOW_NUM
.x_done
    MOV r6 r1

    // The same for y.
    ADD r2 r4 r7
    CMP r8 r7
    BRH ge .y_done
    NEG r4 r4
    ADD r2 r4 r7
    INC r5
    STR r15 r5 SHOW_NUM
.y_done
    MOV r7 r2

    // Busy-wait so the ball moves at a watchable speed.
    LDI r9 DELAY
.wait
    DEC r9
    BRH notzero .wait
    JMP .frame
