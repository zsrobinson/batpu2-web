"""Reference BatPU-2 interpreter for differential tests (test-only).

Transcribed from Batpu2-VM's scripts/Main.cs (ProcessOpcode, RunNextInstruction)
and scripts/Display.cs (StorePort, LoadPort, PushBuffer, PadWithUnderscores),
keeping the VM's own data layout: the screen buffers are indexed [x, 31 - y],
the character buffer is a string, the displays are their label texts.

Where the VM throws (C# Stack.Pop on an empty stack, charValues[data] out of
range) or has no limit (the call stack), this follows BatPU-2 Web's documented
hardware choices: a 17th CAL drops the oldest return address, RET on an empty
stack goes to 0, a character code >= 30 is written as a blank, and characters
past the 10th are dropped.

Input (JSON on stdin): {"program": [words], "steps": n, "rng": [bytes],
"controller": [[cycle, byte], ...], "dump": step or null}
Output: one line per executed instruction: the CRC-32 of the state after it
(hex), or "H" when a HLT stops the run. With "dump", prints the state at that
step as JSON instead.
"""

import json
import sys
import zlib

RES_X = 32
RES_Y = 32
PROGRAM_MEMORY_SIZE = 2048
RAM_SIZE = 256
PORT_COUNT = 16
CHAR_VALUES = [' ', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N',
               'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', '.', '!', '?']


class Display:
    def __init__(self, vm):
        self.vm = vm
        self.display_buffer = [[False] * RES_Y for _ in range(RES_X)]
        self.display_buffer_buffer = [[False] * RES_Y for _ in range(RES_X)]
        self.char_buffer = ""
        self.displayed_num = 0
        self.unsigned = True
        self.pixel_x = 0
        self.pixel_y = 0
        self.text_display = "__________"
        self.num_display = "0"

    def update_num_display(self):
        if self.unsigned:
            self.num_display = str(self.displayed_num)
        else:
            self.num_display = str((self.displayed_num & 0b01111111) + (-128 if (self.displayed_num & 0b10000000) != 0 else 0))

    def clear_buffer(self):
        for x in range(RES_X * RES_Y):
            self.display_buffer_buffer[x % RES_X][x // RES_Y] = False

    def store_port(self, port, data):
        if port == 240:
            self.pixel_x = data & 0b00011111
        elif port == 241:
            self.pixel_y = data & 0b00011111
        elif port == 242:
            if self.pixel_x >= RES_X or self.pixel_y >= RES_Y:
                return
            self.display_buffer_buffer[self.pixel_x][RES_Y - 1 - self.pixel_y] = True
        elif port == 243:
            if self.pixel_x >= RES_X or self.pixel_y >= RES_Y:
                return
            self.display_buffer_buffer[self.pixel_x][RES_Y - 1 - self.pixel_y] = False
        elif port == 245:
            self.display_buffer = [col[:] for col in self.display_buffer_buffer]
        elif port == 246:
            self.clear_buffer()
        elif port == 247:
            # VM: charBuffer += charValues[data] (throws for data >= 30, no limit).
            if len(self.char_buffer) >= 10:
                return
            self.char_buffer += CHAR_VALUES[data] if data < len(CHAR_VALUES) else ' '
        elif port == 248:
            s = self.char_buffer.upper()
            self.text_display = s.ljust(10, '_') if 10 - len(s) > 0 else s
        elif port == 249:
            self.char_buffer = ""
        elif port == 250:
            self.displayed_num = data
            self.update_num_display()
        elif port == 251:
            self.num_display = ""
        elif port == 252:
            self.unsigned = False
            self.update_num_display()
        elif port == 253:
            self.unsigned = True
            self.update_num_display()

    def load_port(self, port):
        if port == 244:
            return 1 if self.display_buffer_buffer[self.pixel_x][RES_Y - 1 - self.pixel_y] else 0
        if port == 254:
            return self.vm.next_random() & 0xFF
        if port == 255:
            return self.vm.get_inputs()
        return 0


class VM:
    def __init__(self, program, rng, controller):
        self.bytecode = [0] * PROGRAM_MEMORY_SIZE
        for i, w in enumerate(program[:PROGRAM_MEMORY_SIZE // 2]):
            self.bytecode[2 * i] = (w >> 8) & 0xFF
            self.bytecode[2 * i + 1] = w & 0xFF
        self.program_counter = 0
        self.ram = [0] * RAM_SIZE
        self.registers = [0] * 16
        self.address_stack = []
        self.zero_flag = False
        self.carry_flag = False
        self.halted = False
        self.display = Display(self)
        self.rng = rng
        self.rng_index = 0
        self.controller = controller
        self.controller_index = 0
        self.controller_value = 0
        self.step_index = 0

    def next_random(self):
        if not self.rng:
            return 0
        v = self.rng[self.rng_index % len(self.rng)]
        self.rng_index += 1
        return v

    def get_inputs(self):
        return self.controller_value

    def update_controller(self):
        while self.controller_index < len(self.controller) and self.controller[self.controller_index][0] <= self.step_index:
            self.controller_value = self.controller[self.controller_index][1] & 0xFF
            self.controller_index += 1

    def run_next_instruction(self):
        self.update_controller()
        index = self.program_counter * 2
        instruction = (self.bytecode[index] << 8 | self.bytecode[index + 1]) & 0xFFFF
        self.process_opcode(instruction)
        self.program_counter %= PROGRAM_MEMORY_SIZE // 2
        self.step_index += 1

    def process_opcode(self, instruction):
        opcode = instruction >> 12
        reg_a = (instruction & 0b111100000000) >> 8
        reg_b = (instruction & 0b11110000) >> 4
        reg_c = instruction & 0b1111
        immediate = instruction & 0b11111111
        address = instruction & 0b1111111111
        cond = (instruction & 0b110000000000) >> 10
        r = self.registers

        if opcode == 0:  # NOP
            self.program_counter += 1
        elif opcode == 1:  # HLT
            self.halted = True
            self.program_counter = 0
        elif opcode == 2:  # ADD
            self.carry_flag = r[reg_a] + r[reg_b] > 255
            r[reg_c] = (r[reg_a] + r[reg_b]) & 0xFF
            self.zero_flag = r[reg_c] == 0
            self.program_counter += 1
        elif opcode == 3:  # SUB
            self.carry_flag = r[reg_a] >= r[reg_b]
            self.zero_flag = r[reg_a] == r[reg_b]
            r[reg_c] = (r[reg_a] - r[reg_b]) & 0xFF
            self.program_counter += 1
        elif opcode == 4:  # NOR
            r[reg_c] = (~(r[reg_a] | r[reg_b])) & 0xFF
            self.zero_flag = r[reg_c] == 0
            self.carry_flag = False
            self.program_counter += 1
        elif opcode == 5:  # AND
            r[reg_c] = (r[reg_a] & r[reg_b]) & 0xFF
            self.zero_flag = r[reg_c] == 0
            self.carry_flag = False
            self.program_counter += 1
        elif opcode == 6:  # XOR
            r[reg_c] = (r[reg_a] ^ r[reg_b]) & 0xFF
            self.zero_flag = r[reg_c] == 0
            self.carry_flag = False
            self.program_counter += 1
        elif opcode == 7:  # RSH
            r[reg_c] = (r[reg_a] >> 1) & 0xFF
            self.program_counter += 1
        elif opcode == 8:  # LDI
            r[reg_a] = immediate
            self.program_counter += 1
        elif opcode == 9:  # ADI
            self.carry_flag = r[reg_a] + immediate > 255
            r[reg_a] = (r[reg_a] + immediate) & 0xFF
            self.zero_flag = r[reg_a] == 0
            self.program_counter += 1
        elif opcode == 10:  # JMP
            self.program_counter = address
        elif opcode == 11:  # BRH
            if (cond == 0 and self.zero_flag) or (cond == 1 and not self.zero_flag) or \
                    (cond == 2 and self.carry_flag) or (cond == 3 and not self.carry_flag):
                self.program_counter = address
            else:
                self.program_counter += 1
        elif opcode == 12:  # CAL
            if len(self.address_stack) >= 16:
                self.address_stack.pop(0)
            self.address_stack.append(self.program_counter + 1)
            self.program_counter = address
        elif opcode == 13:  # RET
            self.program_counter = self.address_stack.pop() if self.address_stack else 0
        elif opcode == 14:  # LOD
            offset = (reg_c & 0b111) + (-8 if ((reg_c & 0b1000) >> 3) == 1 else 0)
            mem_address = (r[reg_a] + offset) & 0xFF
            if mem_address < RAM_SIZE - PORT_COUNT:
                r[reg_b] = self.ram[mem_address]
            else:
                r[reg_b] = self.display.load_port(mem_address)
            self.program_counter += 1
        elif opcode == 15:  # STR
            offset = (reg_c & 0b111) + (-8 if ((reg_c & 0b1000) >> 3) == 1 else 0)
            mem_address = (r[reg_a] + offset) & 0xFF
            if mem_address < RAM_SIZE - PORT_COUNT:
                self.ram[mem_address] = r[reg_b]
            else:
                self.display.store_port(mem_address, r[reg_b])
            self.program_counter += 1

        r[0] = 0

    def state_bytes(self):
        """Canonical state, laid out the same way as the TypeScript side."""
        d = self.display
        out = bytearray()
        out += (self.program_counter & 0xFFFF).to_bytes(2, 'big')
        out.append(1 if self.zero_flag else 0)
        out.append(1 if self.carry_flag else 0)
        out += bytes(self.registers)
        out += bytes(self.ram[:240])
        out.append(len(self.address_stack))
        for i in range(16):
            v = self.address_stack[i] % 1024 if i < len(self.address_stack) else 0
            out += v.to_bytes(2, 'big')
        # Screens as y * 32 + x with y = 0 at the bottom.
        for buf in (d.display_buffer_buffer, d.display_buffer):
            for y in range(32):
                for x in range(32):
                    out.append(1 if buf[x][RES_Y - 1 - y] else 0)
        out.append(d.pixel_x)
        out.append(d.pixel_y)
        out.append(len(d.char_buffer))
        for i in range(10):
            out.append(CHAR_VALUES.index(d.char_buffer[i]) if i < len(d.char_buffer) else 0)
        out += d.text_display.encode('ascii').ljust(10, b'_')
        out += d.num_display.encode('ascii').ljust(4, b' ')
        return bytes(out)

    def state_json(self):
        d = self.display
        return {
            'pc': self.program_counter, 'zero': self.zero_flag, 'carry': self.carry_flag,
            'regs': list(self.registers), 'ram': self.ram[:240], 'stack': [v % 1024 for v in self.address_stack],
            'text': d.text_display, 'num': d.num_display, 'chars': d.char_buffer,
            'pixel': [d.pixel_x, d.pixel_y],
        }


def main():
    spec = json.load(sys.stdin)
    vm = VM(spec['program'], spec.get('rng') or [], spec.get('controller') or [])
    dump = spec.get('dump')
    out = []
    for step in range(spec['steps']):
        vm.run_next_instruction()
        if dump is not None and step == dump:
            print(json.dumps(vm.state_json()))
            return
        if vm.halted:
            out.append('H')
            break
        out.append('%08x' % zlib.crc32(vm.state_bytes()))
    sys.stdout.write('\n'.join(out) + '\n')


if __name__ == '__main__':
    main()
