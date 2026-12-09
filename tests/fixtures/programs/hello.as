// Hello, world for the BatPU-2.
//
// The 10-character display has a buffer: each store to the write_char port
// appends one character to it, and a store to buffer_chars copies the buffer
// onto the display. The display only knows 30 characters: space, A to Z and
// . ! ? (no digits), so a character literal like "H" assembles to its code.

    LDI r15 write_char      // r15 holds the port address we write characters to

    LDI r1 "H"              // load a character code...
    STR r15 r1              // ...and append it to the character buffer
    LDI r1 "E"
    STR r15 r1
    LDI r1 "L"
    STR r15 r1
    STR r15 r1              // r1 still holds "L"
    LDI r1 "O"
    STR r15 r1
    LDI r1 "W"
    STR r15 r1
    LDI r1 "O"
    STR r15 r1
    LDI r1 "R"
    STR r15 r1
    LDI r1 "L"
    STR r15 r1
    LDI r1 "D"
    STR r15 r1

    LDI r15 buffer_chars    // show the buffer (the value stored doesn't matter)
    STR r15 r0
    HLT
