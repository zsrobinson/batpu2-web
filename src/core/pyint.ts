// Python's int() string parsing, for the forms assembler.py relies on.
// assembler.py reads operands with int(word, 0) and define values with
// int(word), and the two accept different spellings: int('0x10', 0) is 16 but
// int('0x10') is an error, and int('007') is 7 but int('007', 0) is an error.

const BASE0 = /^([+-]?)(?:0x((?:_?[0-9a-f])+)|0o((?:_?[0-7])+)|0b((?:_?[01])+)|([1-9](?:_?[0-9])*|0(?:_?0)*))$/i
const BASE10 = /^([+-]?)([0-9](?:_?[0-9])*)$/

/** Python's limit on decimal digits in int() (sys.int_info.default_max_str_digits). */
const MAX_DECIMAL_DIGITS = 4300

function toNumber(sign: string, digits: string, radix: number): number | null {
  const clean = digits.replace(/_/g, '')
  if (radix === 10 && clean.length > MAX_DECIMAL_DIGITS) return null
  let value: number
  if (clean.length > 15) {
    // Past 2^53 precision doesn't matter (every field range is tiny), but keep
    // the magnitude right.
    const prefix = radix === 16 ? '0x' : radix === 8 ? '0o' : radix === 2 ? '0b' : ''
    value = Number(BigInt(prefix + clean))
  } else {
    value = Number.parseInt(clean, radix)
  }
  return sign === '-' ? 0 - value : value
}

/** Python int(s, 0). Returns null where Python raises ValueError. */
export function parsePyInt0(s: string): number | null {
  const m = BASE0.exec(s)
  if (!m) return null
  const [, sign, hex, oct, bin, dec] = m
  if (hex !== undefined) return toNumber(sign, hex, 16)
  if (oct !== undefined) return toNumber(sign, oct, 8)
  if (bin !== undefined) return toNumber(sign, bin, 2)
  return toNumber(sign, dec, 10)
}

/** Python int(s) (base 10, leading zeros allowed). Null where Python raises. */
export function parsePyInt10(s: string): number | null {
  const m = BASE10.exec(s)
  if (!m) return null
  return toNumber(m[1], m[2], 10)
}
