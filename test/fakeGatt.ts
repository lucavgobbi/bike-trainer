/** Fake BluetoothDevice / GATT for device tests. Cast to the Web Bluetooth types at the boundary. */

export interface FakeCharacteristicSpec {
  value?: number[]
  onWrite?: (bytes: number[], ch: FakeCharacteristic) => void
}

export interface FakeDeviceSpec {
  name: string
  services: Record<number, Record<number, FakeCharacteristicSpec>>
}

function toDataView(bytes: number[]): DataView {
  return new DataView(new Uint8Array(bytes).buffer)
}

export class FakeCharacteristic {
  value: DataView | undefined
  /** Every write received, oldest first. */
  writes: number[][] = []
  notifying = false

  private readonly listeners = new Set<(e: Event) => void>()
  private readonly onWrite: FakeCharacteristicSpec['onWrite']

  constructor(spec: FakeCharacteristicSpec) {
    this.value = spec.value ? toDataView(spec.value) : undefined
    this.onWrite = spec.onWrite
  }

  async readValue(): Promise<DataView> {
    if (!this.value) throw new Error('fake characteristic has no value')
    return this.value
  }

  async writeValueWithResponse(data: BufferSource): Promise<void> {
    const u8 = ArrayBuffer.isView(data)
      ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      : new Uint8Array(data)
    const bytes = Array.from(u8)
    this.writes.push(bytes)
    this.onWrite?.(bytes, this)
  }

  async startNotifications(): Promise<FakeCharacteristic> {
    this.notifying = true
    return this
  }

  addEventListener(type: string, cb: (e: Event) => void): void {
    if (type === 'characteristicvaluechanged') this.listeners.add(cb)
  }

  removeEventListener(type: string, cb: (e: Event) => void): void {
    if (type === 'characteristicvaluechanged') this.listeners.delete(cb)
  }

  /** Test hook: deliver a notification/indication (ignored unless notifications are started). */
  notify(bytes: number[]): void {
    if (!this.notifying) return
    this.value = toDataView(bytes)
    // oxlint-disable-next-line unicorn/no-useless-spread -- snapshot: a listener may unsubscribe while we iterate
    for (const cb of [...this.listeners]) cb({ target: this } as unknown as Event)
  }

  /** Test hook: how many listeners are attached. */
  listenerCount(): number {
    return this.listeners.size
  }
}

class FakeService {
  private readonly chars: Map<number, FakeCharacteristic>

  constructor(chars: Map<number, FakeCharacteristic>) {
    this.chars = chars
  }

  async getCharacteristic(uuid: number): Promise<FakeCharacteristic> {
    const ch = this.chars.get(uuid)
    if (!ch) throw new Error(`NotFoundError: characteristic 0x${uuid.toString(16)}`)
    return ch
  }
}

class FakeGatt {
  connected = false
  connectCount = 0

  private readonly services: Map<number, Map<number, FakeCharacteristic>>
  private readonly onDisconnect: () => void

  constructor(services: Map<number, Map<number, FakeCharacteristic>>, onDisconnect: () => void) {
    this.services = services
    this.onDisconnect = onDisconnect
  }

  async connect(): Promise<FakeGatt> {
    this.connected = true
    this.connectCount++
    return this
  }

  disconnect(): void {
    if (!this.connected) return
    this.connected = false
    this.onDisconnect()
  }

  async getPrimaryService(uuid: number): Promise<FakeService> {
    const chars = this.services.get(uuid)
    if (!chars) throw new Error(`NotFoundError: service 0x${uuid.toString(16)}`)
    return new FakeService(chars)
  }
}

class FakeDeviceImpl {
  readonly name: string
  readonly id = 'fake-device'
  readonly gatt: FakeGatt

  private readonly services = new Map<number, Map<number, FakeCharacteristic>>()
  private readonly listeners = new Set<(e: Event) => void>()

  constructor(spec: FakeDeviceSpec) {
    this.name = spec.name
    for (const [svc, chars] of Object.entries(spec.services)) {
      const map = new Map<number, FakeCharacteristic>()
      for (const [uuid, cs] of Object.entries(chars)) map.set(Number(uuid), new FakeCharacteristic(cs))
      this.services.set(Number(svc), map)
    }
    this.gatt = new FakeGatt(this.services, () => this.fireDisconnected())
  }

  addEventListener(type: string, cb: (e: Event) => void): void {
    if (type === 'gattserverdisconnected') this.listeners.add(cb)
  }

  removeEventListener(type: string, cb: (e: Event) => void): void {
    if (type === 'gattserverdisconnected') this.listeners.delete(cb)
  }

  /** Test hook: look up a fake characteristic to call `notify` or read `writes`. */
  ch(service: number, characteristic: number): FakeCharacteristic {
    const ch = this.services.get(service)?.get(characteristic)
    if (!ch) throw new Error('unknown fake characteristic')
    return ch
  }

  /** Test hook: the link drops (notifications stop, `gattserverdisconnected` fires). */
  simulateDisconnect(): void {
    this.gatt.disconnect()
  }

  private fireDisconnected(): void {
    for (const c of this.services.values()) for (const ch of c.values()) ch.notifying = false
    // oxlint-disable-next-line unicorn/no-useless-spread -- snapshot: a listener may unsubscribe while we iterate
    for (const cb of [...this.listeners]) cb({ target: this } as unknown as Event)
  }
}

export type FakeDevice = BluetoothDevice & Pick<FakeDeviceImpl, 'ch' | 'simulateDisconnect' | 'gatt'>

export function createFakeDevice(spec: FakeDeviceSpec): FakeDevice {
  return new FakeDeviceImpl(spec) as unknown as FakeDevice
}
