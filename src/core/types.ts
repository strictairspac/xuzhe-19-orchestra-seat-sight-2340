export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

/** 舞台平面坐标：横向偏移与台口深度成对使用。 */
export type Placement = { x: number; depth: number }
export type DraftPoint = { pointId: string; name: string; group: string; x: number; depth: number }
export type Draft = { id: string; at: string; points: DraftPoint[] }
export type SheetSource = 'crew' | 'field'
export type MeasureReading = { pointId: string; x: number | null; depth: number | null; removed: boolean }
export type MeasureSheet = {
  id: string
  fingerprint: string
  draftId: string
  crew: string
  submittedAt: string
  importedAt: string
  source: SheetSource
  readings: MeasureReading[]
}
export type SubmittedReading = {
  sheetId: string
  crew: string
  submittedAt: string
  importedAt: string
  source: SheetSource
  x: number
  depth: number
}
export type TrackStatus = 'measured' | 'pending' | 'conflict' | 'resolved' | 'removed'
export type ResolutionSource = 'reading' | 'baseline' | 'field' | 'manual'
export type PointResolution = {
  pointId: string
  draftId: string
  x: number
  depth: number
  removed?: boolean
  source: ResolutionSource
  by: string
  at: string
  note: string
  reading?: SubmittedReading
}
export type FieldChange = {
  placement: Placement
  removed: boolean
  crew: string
  submittedAt: string
  importedAt: string
  sheetId: string
}
export type PointTrack = {
  pointId: string
  name: string
  group: string
  baseline: Placement
  status: TrackStatus
  conflict: boolean
  placement: Placement
  source: ResolutionSource | 'pending' | 'reading'
  readings: SubmittedReading[]
  applied?: SubmittedReading
  resolution?: PointResolution
  field?: FieldChange
}

export type State = {
  items: Item[]
  runs: Snapshot[]
  handoffs: Handoff[]
  role: Role
  drafts: Draft[]
  sheets: MeasureSheet[]
  resolutions: Record<string, PointResolution>
}
