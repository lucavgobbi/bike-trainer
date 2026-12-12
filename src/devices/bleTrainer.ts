import type { ByteLog } from '../ble/byteLog'
import { ControlPointError, ControlPointQueue } from '../ble/controlPointQueue'
import {
  encodeRequestControl,
  encodeSetSimulation,
  encodeSetTargetPower,
  encodeStartOrResume,
  OP,
  parseControlPointResponse,
  parseFtmsFeature,
  parseIndoorBikeData,
  parseSupportedPowerRange,
  type PowerRange,
} from '../ble/ftms'
import { clampGrade, clampTargetPower, DEFAULT_POWER_RANGE } from '../ble/safety'
import {
  FTMS_CONTROL_POINT,
  FTMS_FEATURE,
  FTMS_SERVICE,
  INDOOR_BIKE_DATA,
  SUPPORTED_POWER_RANGE,
} from '../ble/uuids'
import { Emitter } from '../util/emitter'
import { BleDevice } from './bleDevice'
import type {
  ControlMode,
  SensorReading,
  TrainerCapabilities,
  TrainerDevice,
} from './types'

interface ControlCommand {
  mode: ControlMode
  value: number
}

/** Short text for a Control Point write, for the byte log. */
function describeCommand(bytes: Uint8Array): string {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  switch (bytes[0]) {
    case OP.requestControl:
      return 'request control'
    case OP.startOrResume:
      return 'start/resume'
    case OP.setTargetPower:
      return `set target power ${v.getInt16(1, true)} W`
    case OP.setSimulation:
      return `set simulation grade ${v.getInt16(3, true) / 100} %`
    default:
      return `op 0x${bytes[0].toString(16).padStart(2, '0')}`
  }
}

export class BleTrainer extends BleDevice implements TrainerDevice {
  readonly kind = 'trainer' as const
  capabilities: TrainerCapabilities | null = null
  controlMode: ControlMode | null = null

  private readonly queue: ControlPointQueue
  private readonly controlErrors = new Emitter<ControlPointError>()
  private controlPoint: BluetoothRemoteGATTCharacteristic | null = null
  private controlReady = false
  private lastCommand: ControlCommand | null = null
  private establishing: Promise<void> | null = null

  constructor(device: BluetoothDevice, log: ByteLog) {
    super(device, log)
    this.queue = new ControlPointQueue(async (bytes) => {
      const cp = this.controlPoint
      if (!cp) throw new Error('Control Point not available')
      this.logOut(FTMS_CONTROL_POINT, bytes, describeCommand(bytes))
      await cp.writeValueWithResponse(new Uint8Array(bytes))
    })
  }

  onControlError(cb: (e: ControlPointError) => void): () => void {
    return this.controlErrors.on(cb)
  }

  async setSimulation(gradePercent: number): Promise<void> {
    await this.command({ mode: 'sim', value: clampGrade(gradePercent) })
  }

  async setTargetPower(watts: number): Promise<void> {
    const range = this.capabilities?.powerRange ?? DEFAULT_POWER_RANGE
    await this.command({ mode: 'erg', value: clampTargetPower(watts, range) })
  }

  protected override onDropped(): void {
    this.controlReady = false
    this.queue.reset()
  }

  protected override async setup(server: BluetoothRemoteGATTServer): Promise<void> {
    const service = await server.getPrimaryService(FTMS_SERVICE)

    const features = parseFtmsFeature(
      await this.read(service, FTMS_FEATURE, (v) => {
        const f = parseFtmsFeature(v)
        return `sim ${f.simSupported ? 'yes' : 'no'}, erg ${f.ergSupported ? 'yes' : 'no'}`
      }),
    )
    let powerRange: PowerRange = DEFAULT_POWER_RANGE
    try {
      const view = await this.read(service, SUPPORTED_POWER_RANGE, (v) => {
        const r = parseSupportedPowerRange(v)
        return `power range ${r.min}–${r.max} W, step ${r.increment}`
      })
      powerRange = parseSupportedPowerRange(view)
    } catch {
      // Characteristic missing or unreadable: keep the default range.
    }
    this.capabilities = { sim: features.simSupported, erg: features.ergSupported, powerRange }

    await this.subscribe(service, INDOOR_BIKE_DATA, (v) => {
      const d = parseIndoorBikeData(v)
      const reading: SensorReading = {}
      const parts: string[] = []
      if (d.power !== undefined) {
        reading.power = d.power
        parts.push(`power ${d.power} W`)
      }
      if (d.cadence !== undefined) {
        reading.cadence = d.cadence
        parts.push(`cadence ${d.cadence} rpm`)
      }
      if (d.speedKmh !== undefined) {
        reading.speedKmh = d.speedKmh
        parts.push(`speed ${d.speedKmh} km/h`)
      }
      this.readings.emit(reading)
      return parts.join(', ')
    })
    this.controlPoint = await this.subscribe(service, FTMS_CONTROL_POINT, (v) => {
      this.queue.handleResponse(v)
      const res = parseControlPointResponse(v)
      return res
        ? `response to op 0x${res.requestOpCode.toString(16).padStart(2, '0')}: ${res.result}`
        : 'unrecognised response'
    })

    // A rejected command (e.g. control not permitted) is surfaced via onControlError;
    // it must not fail the connection itself.
    try {
      await this.establishControl()
      if (this.lastCommand) await this.send(this.lastCommand)
    } catch (e) {
      if (!(e instanceof ControlPointError) || !this.device.gatt?.connected) throw e
      this.controlErrors.emit(e)
    }
  }

  /** Request Control then Start/Resume (whose rejection is tolerated). Shared so callers don't race. */
  private establishControl(): Promise<void> {
    this.establishing ??= (async () => {
      try {
        await this.queue.send(encodeRequestControl())
        try {
          await this.queue.send(encodeStartOrResume())
        } catch (e) {
          // Trainers may reject Start/Resume when already started: note it and carry on.
          if (!(e instanceof ControlPointError) || !this.device.gatt?.connected) throw e
          this.logNote(FTMS_CONTROL_POINT, `start/resume rejected (${e.result}), continuing`)
        }
        this.controlReady = true
      } finally {
        this.establishing = null
      }
    })()
    return this.establishing
  }

  /**
   * Remember the command (re-sent after a reconnect). While connected, write it now, first
   * (re-)requesting control if an earlier request was refused. While disconnected or
   * reconnecting, defer silently.
   */
  private async command(cmd: ControlCommand): Promise<void> {
    this.lastCommand = cmd
    if (!this.controlReady && this.status !== 'connected') return
    try {
      if (!this.controlReady) await this.establishControl()
      await this.send(cmd)
    } catch (e) {
      // After a drop the queue rejects everything; that isn't a control error.
      if (e instanceof ControlPointError && this.status === 'connected') this.controlErrors.emit(e)
      throw e
    }
  }

  private async send(cmd: ControlCommand): Promise<void> {
    await this.queue.send(
      cmd.mode === 'sim'
        ? encodeSetSimulation({ gradePercent: cmd.value })
        : encodeSetTargetPower(cmd.value),
    )
    this.controlMode = cmd.mode
  }
}

/** Opens Chrome's device picker; call from a click handler. Returns the device unconnected. */
export async function requestBleTrainer(log: ByteLog): Promise<TrainerDevice> {
  const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [FTMS_SERVICE] }] })
  return new BleTrainer(device, log)
}
