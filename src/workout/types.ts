/** Targets are percent of FTP (75 = 75 %). */
export type Step =
  | { kind: 'steady'; durationS: number; targetPct: number }
  | { kind: 'ramp'; durationS: number; fromPct: number; toPct: number }
  | { kind: 'free'; durationS: number }

export type Block = Step | { kind: 'repeat'; count: number; steps: Step[] }

export interface Workout {
  id: string
  name: string
  blocks: Block[]
  builtIn?: boolean
}
