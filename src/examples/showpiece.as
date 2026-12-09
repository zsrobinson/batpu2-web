// Pong against the computer.
//
// Controls: Up and Down move your paddle (on the left).
//
// The computer's paddle (on the right) only starts chasing the ball once it
// crosses the net, so a ball sent off at an angle can get past it. Where
// the ball meets a paddle sets its new angle: the bottom third sends it
// down, the middle straight, the top third up. The number display counts
// the hits in the current rally; the character display says who scored.

define IO 248               // r15 = 248 reaches every port with an offset
define SET_X -8             // pixel_x
define SET_Y -7             // pixel_y
define DRAW -6              // draw_pixel
define SHOW -3              // buffer_screen
define CLEAR_SCREEN -2      // clear_screen_buffer
define PUT_CHAR -1          // write_char
define SHOW_CHARS 0         // buffer_chars
define CLEAR_CHARS 1        // clear_chars_buffer
define SHOW_NUM 2           // show_number
define RANDOM 6             // rng
define BUTTONS 7            // controller_input

define UP 8
define DOWN 2

define PLAYER_X 1           // paddle columns
define CPU_X 30
define NET_X 16
define PADDLE 6             // paddle height
define TOP 26               // highest paddle bottom: 32 - PADDLE
define DELAY 100            // busy-wait loop count per frame
define POINT_PAUSE 30       // frames to wait after a point

// Registers
//   r1, r2  ball x, y                 r5  your paddle's bottom y
//   r3, r4  ball step in x, y         r6  computer paddle's bottom y
//           (1, 0 or 255 for -1)      r7  hits this rally
//   r9-r13  scratch
//   r14     the constant 32           r15 port base (IO)

    LDI r15 IO
    LDI r14 32
    STR r15 r0 CLEAR_CHARS
    LDI r9 "P"
    STR r15 r9 PUT_CHAR
    LDI r9 "O"
    STR r15 r9 PUT_CHAR
    LDI r9 "N"
    STR r15 r9 PUT_CHAR
    LDI r9 "G"
    STR r15 r9 PUT_CHAR
    STR r15 r0 SHOW_CHARS
    LDI r5 13
    LDI r6 13
    LDI r3 1                // the first serve goes to the computer
    JMP .serve

.frame
    // Your paddle.
    LOD r15 r9 BUTTONS
    LDI r10 UP
    AND r9 r10 r0
    BRH zero .no_up
    LDI r10 TOP
    CMP r5 r10
    BRH ge .no_up           // already at the top
    INC r5
.no_up
    LDI r10 DOWN
    AND r9 r10 r0
    BRH zero .no_down
    CMP r5 r0
    BRH zero .no_down       // already at the bottom
    DEC r5
.no_down

    // The computer's paddle: once the ball is coming its way and has crossed
    // the net, move the paddle's middle toward it, one pixel per frame.
    LDI r10 1
    CMP r3 r10
    BRH ne .cpu_done        // the ball is moving away
    LDI r10 NET_X
    CMP r1 r10
    BRH lt .cpu_done        // not over the net yet
    MOV r6 r10
    ADI r10 2               // r10 = middle of the paddle
    CMP r2 r10
    BRH eq .cpu_done        // lined up already
    BRH lt .cpu_down        // ball is lower
    LDI r10 TOP
    CMP r6 r10
    BRH ge .cpu_done
    INC r6
    JMP .cpu_done
.cpu_down
    CMP r6 r0
    BRH zero .cpu_done
    DEC r6
.cpu_done

    // Ball, vertically: bounce off the top and bottom. Stepping down from 0
    // gives 255, so "31 >= new y" checks both edges at once.
    ADD r2 r4 r9
    LDI r10 31
    CMP r10 r9
    BRH ge .y_done
    NEG r4 r4
    ADD r2 r4 r9
.y_done
    MOV r9 r2

    // Ball, horizontally: about to enter a paddle's column?
    ADD r1 r3 r9
    LDI r10 PLAYER_X
    CMP r9 r10
    BRH ne .not_player
    MOV r5 r11
    CAL .hit
.not_player
    LDI r10 CPU_X
    CMP r9 r10
    BRH ne .not_cpu
    MOV r6 r11
    CAL .hit
.not_cpu
    ADD r1 r3 r9            // again, in case the ball bounced
    LDI r10 31
    CMP r10 r9
    BRH ge .x_done          // still on the screen

    // Off an edge: a point. x = 32 means it passed the computer.
    STR r15 r0 CLEAR_CHARS
    LDI r10 32
    CMP r9 r10
    BRH eq .you_scored
    LDI r9 "C"
    STR r15 r9 PUT_CHAR
    LDI r9 "P"
    STR r15 r9 PUT_CHAR
    LDI r9 "U"
    STR r15 r9 PUT_CHAR
    LDI r3 255              // serve toward you
    JMP .scored
.you_scored
    LDI r9 "Y"
    STR r15 r9 PUT_CHAR
    LDI r9 "O"
    STR r15 r9 PUT_CHAR
    LDI r9 "U"
    STR r15 r9 PUT_CHAR
    LDI r3 1                // serve toward the computer
.scored
    LDI r9 " "
    STR r15 r9 PUT_CHAR
    LDI r9 "S"
    STR r15 r9 PUT_CHAR
    LDI r9 "C"
    STR r15 r9 PUT_CHAR
    LDI r9 "O"
    STR r15 r9 PUT_CHAR
    LDI r9 "R"
    STR r15 r9 PUT_CHAR
    LDI r9 "E"
    STR r15 r9 PUT_CHAR
    LDI r9 "!"
    STR r15 r9 PUT_CHAR
    STR r15 r0 SHOW_CHARS
    LDI r12 POINT_PAUSE     // a short pause before the next serve
.pause
    CAL .wait
    DEC r12
    BRH notzero .pause

    // Serve from the middle, up or down at random.
.serve
    LDI r7 0
    STR r15 r7 SHOW_NUM
    LDI r1 15
    LDI r2 16
    LDI r4 1
    LOD r15 r9 RANDOM
    LDI r10 1
    AND r9 r10 r0
    BRH zero .draw
    LDI r4 255
    JMP .draw

.x_done
    MOV r9 r1

    // Draw everything and show it.
.draw
    STR r15 r0 CLEAR_SCREEN
    LDI r9 PLAYER_X
    MOV r5 r10
    CAL .paddle
    LDI r9 CPU_X
    MOV r6 r10
    CAL .paddle
    LDI r9 NET_X            // a dashed net: every other pixel
    STR r15 r9 SET_X
    LDI r10 0
.net
    STR r15 r10 SET_Y
    STR r15 r0 DRAW
    ADI r10 2
    CMP r10 r14
    BRH lt .net
    STR r15 r1 SET_X        // the ball
    STR r15 r2 SET_Y
    STR r15 r0 DRAW
    STR r15 r0 SHOW
    CAL .wait
    JMP .frame

// hit: if the ball's y (r2) is within the paddle starting at r11, bounce it
// back and pick its new angle. Changes r12, r13.
.hit
    SUB r2 r11 r12          // r12 = how far up the paddle the ball is
    BRH lt .hit_done        // below the paddle (the subtraction borrowed)
    LDI r13 PADDLE
    CMP r12 r13
    BRH ge .hit_done        // above the paddle
    NEG r3 r3               // reverse
    LDI r4 255              // bottom third: down
    LDI r13 2
    CMP r12 r13
    BRH lt .hit_count
    LDI r4 0                // middle third: straight
    LDI r13 4
    CMP r12 r13
    BRH lt .hit_count
    LDI r4 1                // top third: up
.hit_count
    INC r7
    STR r15 r7 SHOW_NUM
.hit_done
    RET

// paddle: draws a paddle at x = r9 from y = r10 upward. Changes r10, r11.
.paddle
    STR r15 r9 SET_X
    LDI r11 PADDLE
.paddle_loop
    STR r15 r10 SET_Y
    STR r15 r0 DRAW
    INC r10
    DEC r11
    BRH notzero .paddle_loop
    RET

// wait: busy-waits for one frame's worth of time. Changes r13.
.wait
    LDI r13 DELAY
.wait_loop
    DEC r13
    BRH notzero .wait_loop
    RET
