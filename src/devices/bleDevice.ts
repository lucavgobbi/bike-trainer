import type { ByteLog } from '../ble/byteLog'
import { characteristicName } from '../ble/uuids'
import { Reconnector, type ConnectionStatus } from '../ble/reconnector'
import { toHex } from '../util/bytes'
import { Emitter } from '../util/emitter'
import type { DeviceKind, SensorReading } from './types'

/**
 * Shared plumbing for the Web Bluetooth devices: connection status via `Reconnector` (the
 * subclass `setup` runs on the first connect and again on every reconnect), notification
 * subscriptions with byte logging, and the drop / user-disconnect handling.
 */
export abstract class BleDevice {
  abstract readonly kind: DeviceKind
  readonly simulated = false

  protected readonly device: BluetoothDevice
  protected readonly log: ByteLog
  protected readonly readings = new Emitter<SensorReading>()
  private readonly reconnector: Reconnector
  private cleanups: (() => void)[] = []
  private userDisconnected = false

  constructor(device: BluetoothDevice, log: ByteLog) {
    this.device = device
    this.log = log
    this.reconnector = new Reconnector(() => this.connectOnce())
  }

  private readonly onGattDisconnected = () => {
    if (this.userDisconnected) return
    this.onDropped()
    this.reconnector.handleDisconnect()
  }

  get name(): string {
    return this.device.name ?? 'Unknown device'
  }

  get status(): ConnectionStatus {
    return this.reconnector.status
  }

  onStatus(cb: (s: ConnectionStatus) => void): () => void {
    return this.reconnector.onStatus(cb)
  }

  onReading(cb: (r: SensorReading) => void): () => void {
    return this.readings.on(cb)
  }

  async connect(): Promise<void> {
    this.userDisconnected = false
    // Re-adding the same listener is a no-op, so repeated connects don't stack it.
    this.device.addEventListener('gattserverdisconnected', this.onGattDisconnected)
    await this.reconnector.start()
  }

  async disconnect(): Promise<void> {
    this.userDisconnected = true
    this.reconnector.stop()
    this.device.removeEventListener('gattserverdisconnected', this.onGattDisconnected)
    this.removeListeners()
    this.onDropped()
    this.device.gatt?.disconnect()
  }

  /** Discover services and subscribe; runs on every (re)connect. */
  protected abstract setup(server: BluetoothRemoteGATTServer): Promise<void>

  /** The link went away (unexpected drop or `disconnect()`): clear per-connection state. */
  protected onDropped(): void {}

  protected logIn(uuid: number, view: DataView, decoded?: string): void {
    this.log.add({
      t: Date.now(),
      device: this.name,
      direction: 'in',
      characteristic: characteristicName(uuid),
      hex: toHex(view),
      decoded,
    })
  }

  protected logOut(uuid: number, bytes: Uint8Array, decoded?: string): void {
    this.log.add({
      t: Date.now(),
      device: this.name,
      direction: 'out',
      characteristic: characteristicName(uuid),
      hex: toHex(bytes),
      decoded,
    })
  }

  /** A log line with no packet bytes (e.g. a rejected command that was tolerated). */
  protected logNote(uuid: number, decoded: string): void {
    this.log.add({
      t: Date.now(),
      device: this.name,
      direction: 'in',
      characteristic: characteristicName(uuid),
      hex: '',
      decoded,
    })
  }

  /** Read a characteristic and log the bytes. */
  protected async read(
    service: BluetoothRemoteGATTService,
    uuid: number,
    describe: (v: DataView) => string,
  ): Promise<DataView> {
    const ch = await service.getCharacteristic(uuid)
    const view = await ch.readValue()
    this.logIn(uuid, view, describe(view))
    return view
  }

  /**
   * Start notifications/indications on a characteristic. `handle` processes each packet and
   * returns a short decoded summary for the byte log; a malformed packet is logged, not thrown.
   */
  protected async subscribe(
    service: BluetoothRemoteGATTService,
    uuid: number,
    handle: (v: DataView) => string,
  ): Promise<BluetoothRemoteGATTCharacteristic> {
    const ch = await service.getCharacteristic(uuid)
    const listener = (e: Event) => {
      const view = (e.target as BluetoothRemoteGATTCharacteristic).value
      if (!view) return
      let decoded: string
      try {
        decoded = handle(view)
      } catch {
        decoded = 'malformed packet'
      }
      this.logIn(uuid, view, decoded)
    }
    ch.addEventListener('characteristicvaluechanged', listener)
    this.cleanups.push(() => ch.removeEventListener('characteristicvaluechanged', listener))
    await ch.startNotifications()
    return ch
  }

  private removeListeners(): void {
    for (const c of this.cleanups) c()
    this.cleanups = []
  }

  private async connectOnce(): Promise<void> {
    this.removeListeners()
    const gatt = this.device.gatt
    if (!gatt) throw new Error('Device has no GATT server')
    try {
      const server = await gatt.connect()
      await this.setup(server)
      // A drop during setup surfaces as failed writes; don't report a dead link as connected.
      if (!gatt.connected) throw new Error('Disconnected during setup')
    } catch (e) {
      gatt.disconnect()
      throw e
    }
  }
}
