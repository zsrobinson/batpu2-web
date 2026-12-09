// Counts from 0 to 255 on the number display, forever.
//
// Registers are 8 bits wide, so adding 1 to 255 wraps around to 0.
// Controls: A switches the display to signed mode (-128..127),
//           B switches back to unsigned mode (0..255).

define A_BUTTON 32
define B_BUTTON 16
define DELAY 60             // inner loop count; sets the counting speed

    LDI r14 controller_input
    LDI r15 show_number
    LDI r1 0                // r1 is the counter

.loop
    STR r15 r1              // show the counter

    // Check the buttons once per count.
    LOD r14 r2              // r2 = controller bits
    LDI r3 A_BUTTON
    AND r2 r3 r0            // only the flags matter, so the result goes to r0
    BRH zero .check_b
    LDI r4 signed_mode
    STR r4 r0
.check_b
    LDI r3 B_BUTTON
    AND r2 r3 r0
    BRH zero .wait
    LDI r4 unsigned_mode
    STR r4 r0

    // Busy-wait so the numbers don't fly past too quickly.
.wait
    LDI r5 DELAY
.wait_loop
    DEC r5                  // DEC sets the zero flag when r5 reaches 0
    BRH notzero .wait_loop

    INC r1
    JMP .loop
