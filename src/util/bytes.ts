/** "44 00 F6 09" — uppercase hex, space-separated. */
export function toHex(bytes: Uint8Array | DataView): string {
  const u8 =
    bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return Array.from(u8, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ')
}

/** Little-endian cursor over a DataView; every read advances `offset`. */
export class ByteReader {
  offset = 0

  private readonly view: DataView

  constructor(view: DataView) {
    this.view = view
  }

  u8(): number {
    const v = this.view.getUint8(this.offset)
    this.offset += 1
    return v
  }

  u16(): number {
    const v = this.view.getUint16(this.offset, true)
    this.offset += 2
    return v
  }

  s16(): number {
    const v = this.view.getInt16(this.offset, true)
    this.offset += 2
    return v
  }

  u24(): number {
    const v =
      this.view.getUint8(this.offset) |
      (this.view.getUint8(this.offset + 1) << 8) |
      (this.view.getUint8(this.offset + 2) << 16)
    this.offset += 3
    return v
  }

  u32(): number {
    const v = this.view.getUint32(this.offset, true)
    this.offset += 4
    return v
  }

  skip(n: number): void {
    this.offset += n
  }

  remaining(): number {
    return this.view.byteLength - this.offset
  }
}
