import type {
  Draft, DraftPoint, FieldChange, Item, MeasureReading, MeasureSheet, Placement, PointResolution,
  PointTrack, ResolutionSource, State, SubmittedReading,
} from '../core/types'

export function round(value: number) {
  return Math.round(value * 1000) / 1000
}

export function createDraft(items: Item[], at = new Date().toISOString(), id: string = crypto.randomUUID()): Draft {
  return {
    id,
    at,
    points: items.map(item => ({
      pointId: item.id,
      name: item.name,
      group: item.group,
      x: round(Number(item.values.x)),
      depth: round(Number(item.values.depth)),
    })),
  }
}

export function activeDraft(state: State): Draft | undefined {
  return state.drafts.at(-1)
}

/** 测量底稿以最近一次导出为准；尚未导出时按当前记录实时生成。 */
export function workingDraft(state: State): Draft {
  return activeDraft(state) ?? createDraft(state.items, new Date(0).toISOString(), 'working')
}

const csvHeader = ['point_id', 'name', 'group', 'x_offset_m', 'depth_m', 'crew', 'submitted_at', 'removed']

export function draftCsv(draft: Draft) {
  const lines = [csvHeader.join(',')]
  for (const point of draft.points) {
    lines.push([point.pointId, point.name, point.group, point.x, point.depth, '', '', ''].map(cell => csvCell(String(cell))).join(','))
  }
  return lines.join('\r\n') + '\r\n'
}

export function draftJson(draft: Draft) {
  return JSON.stringify({ draft: draft.id, at: draft.at, unit: 'm', points: draft.points }, null, 2)
}

function csvCell(value: string) {
  return /[",\r\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value
}

const aliases = {
  pointId: ['pointid', 'id', 'point', '点位', '点位编号', '编号', '点位号'],
  name: ['name', '名称', '点位名称'],
  crew: ['crew', '组', '组别', '测量组', '测量组别', '小组'],
  submittedAt: ['submittedat', 'time', 'measuredat', '测量时间', '提交时间', '交回时间', '交回'],
  x: ['xoffsetm', 'xoffset', 'x', '横向偏移', '横向', '偏移'],
  depth: ['depthm', 'depth', '台口深度', '纵深', '深度'],
  removed: ['removed', '撤点', '撤除', '已撤点', '取消'],
  source: ['source', '来源', '记录来源', '记录类型', '点位来源'],
  draft: ['draft', 'draftid', '底稿', '底稿编号'],
}

function normKey(key: string) {
  return key.trim().toLocaleLowerCase().replace(/[\s_\-:：,，]/g, '')
}

function pick(row: Record<string, string>, names: string[]) {
  for (const [key, value] of Object.entries(row)) {
    if (names.includes(normKey(key))) return value
  }
  return undefined
}

type ParsedSheet = { crew: string; submittedAt: string; source: 'crew' | 'field'; draftId: string; rows: Record<string, string>[] }

export type IntakeIssue = { row: number; pointId: string; message: string }

export function parseSheetText(text: string, fileName = ''): { parsed?: ParsedSheet; error?: string } {
  const trimmed = text.replace(/^﻿/, '').trim()
  if (!trimmed) return { error: '测量单内容为空。' }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return { parsed: parseJsonSheet(JSON.parse(trimmed), fileName) }
    } catch {
      return { error: '无法解析测量单 JSON。' }
    }
  }
  return parseCsvSheet(trimmed, fileName)
}

function parseJsonSheet(data: any, fileName: string): ParsedSheet {
  // 兼容 {draft, sheet}、{draft, points}、裸数组和直接 readings 列表。
  const root = data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  const meta = (root.sheet && typeof root.sheet === 'object' ? root.sheet : root) as Record<string, any>
  const points = Array.isArray(data) ? data : (meta.readings ?? meta.points ?? root.readings ?? root.points)
  if (!Array.isArray(points)) throw new Error('sheet')
  const rows: Record<string, string>[] = []
  for (const point of points) {
    if (!point || typeof point !== 'object') continue
    const row: Record<string, string> = { point_id: String(point.pointId ?? point.point_id ?? point.id ?? '') }
    if (point.name !== undefined) row.name = String(point.name)
    if (point.x !== undefined && point.x !== null) row.x = String(point.x)
    if (point.depth !== undefined && point.depth !== null) row.depth = String(point.depth)
    if (point.removed) row.removed = '撤点'
    rows.push(row)
  }
  const source = detectSource(String(meta.source ?? meta.来源 ?? ''), fileName)
  return {
    crew: String(meta.crew ?? meta.组别 ?? meta.测量组 ?? '').trim() || crewFromFile(fileName, source),
    submittedAt: String(meta.submittedAt ?? meta.提交时间 ?? meta.交回时间 ?? '').trim(),
    source,
    draftId: String(root.draft ?? meta.draft ?? meta.draftId ?? meta.底稿 ?? '').trim(),
    rows,
  }
}

function parseCsvSheet(text: string, fileName: string): { parsed?: ParsedSheet; error?: string } {
  const records = splitCsv(text)
  if (!records.length) return { error: '测量单缺少内容。' }

  const headerIndex = records.findIndex(record => {
    const keys = record.map(normKey)
    const hasPoint = keys.some(key => aliases.pointId.includes(key))
    const hasX = keys.some(key => aliases.x.includes(key))
    const hasDepth = keys.some(key => aliases.depth.includes(key))
    return hasPoint && hasX && hasDepth
  })

  if (headerIndex >= 0) {
    const meta = metaPairs(records.slice(0, headerIndex))
    const header = records[headerIndex].map(key => key.trim())
    const rows = records.slice(headerIndex + 1).map(record => Object.fromEntries(header.map((key, index) => [key, (record[index] ?? '').trim()])))
    const first = rows[0] ?? {}
    const source = detectSource(meta.source || pick(first, aliases.source) || '', fileName)
    return {
      parsed: {
        crew: (meta.crew || pick(first, aliases.crew) || '').trim() || crewFromFile(fileName, source),
        submittedAt: (meta.submittedAt || pick(first, aliases.submittedAt) || '').trim(),
        source,
        draftId: (meta.draft || pick(first, aliases.draft) || '').trim(),
        rows,
      },
    }
  }

  // 组头测量单：第一行组名，第二行点位编号，第三行横向偏移，第四行台口深度，可另附撤点行。
  if (records.length < 4) return { error: '测量单缺少点位编号、横向偏移或台口深度行。' }
  const labels = records.map(record => record.map(normKey))
  const removedIndex = labels.findIndex((record, index) => index > 0 && record.some(cell => aliases.removed.includes(cell)))
  const pointIds = records[1].map(value => value.trim())
  const xLine = records[2].map(value => value.trim())
  const depthLine = records[3].map(value => value.trim())
  if (!pointIds.some(Boolean)) return { error: '组头测量单缺少点位编号。' }
  const source = detectSource(records[0].join(' '), fileName)
  const crew = records[0].map(value => value.trim()).filter(Boolean).join(' ') || crewFromFile(fileName, source)
  const rows = pointIds.map((pointId, index) => ({
    point_id: pointId,
    x: xLine[index] ?? '',
    depth: depthLine[index] ?? '',
    removed: removedIndex >= 0 ? (records[removedIndex][index] ?? '').trim() : '',
  }))
  return { parsed: { crew, submittedAt: '', source, draftId: '', rows } }
}

function metaPairs(records: string[][]) {
  const meta = { crew: '', submittedAt: '', source: '', draft: '' }
  for (const record of records) {
    if (record.length < 2) continue
    const key = normKey(record[0])
    const value = record.slice(1).join(' ').trim()
    if (aliases.crew.includes(key)) meta.crew = meta.crew || value
    else if (aliases.submittedAt.includes(key)) meta.submittedAt = meta.submittedAt || value
    else if (aliases.source.includes(key)) meta.source = meta.source || value
    else if (aliases.draft.includes(key)) meta.draft = meta.draft || value
  }
  return meta
}

function detectSource(value: string, fileName: string): 'crew' | 'field' {
  const text = (value + ' ' + fileName).toLocaleLowerCase()
  return /现场|field/.test(text) ? 'field' : 'crew'
}

function crewFromFile(fileName: string, source: 'crew' | 'field') {
  if (!fileName) return source === 'field' ? '现场记录' : '未署名测量组'
  const name = fileName.replace(/\.[^.]+$/, '').replace(/^现场记录[·\-_]?/, '').trim()
  return name || (source === 'field' ? '现场记录' : '未署名测量组')
}

function splitCsv(text: string) {
  const rows: string[][] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1 }
      else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') { cells.push(cell); cell = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      cells.push(cell); cell = ''
      if (cells.some(value => value.trim())) rows.push(cells)
      cells = []
    } else cell += char
  }
  cells.push(cell)
  if (cells.some(value => value.trim())) rows.push(cells)
  return rows
}

function parseNumber(raw: string) {
  const value = Number(raw.replace(/,/g, '.').replace(/[m米]/g, '').trim())
  return Number.isFinite(value) ? value : Number.NaN
}

function truthyRemoved(raw: string) {
  return ['1', 'yes', 'y', 'true', '是', '撤点', '撤除', '已撤点', '取消'].includes(raw.trim().toLocaleLowerCase())
}

export type SheetIntake = { sheet: MeasureSheet; issues: IntakeIssue[] }

export function interpretSheet(parsed: ParsedSheet, draft: Draft, importedAt: string): SheetIntake {
  const issues: IntakeIssue[] = []
  const readings: MeasureReading[] = []
  const known = new Set(draft.points.map(point => point.pointId))
  const seen = new Set<string>()
  const submittedAt = validTime(parsed.submittedAt) ?? importedAt
  parsed.rows.forEach((row, index) => {
    const pointId = String(pick(row, aliases.pointId) ?? '').trim()
    const rowNumber = index + 1
    if (!pointId) { issues.push({ row: rowNumber, pointId: '', message: '缺少点位编号，已跳过。' }); return }
    if (!known.has(pointId)) { issues.push({ row: rowNumber, pointId, message: '点位不在当前底稿中，已跳过。' }); return }
    if (seen.has(pointId)) { issues.push({ row: rowNumber, pointId, message: '点位重复出现，仅保留首次读数。' }); return }
    const removed = truthyRemoved(String(pick(row, aliases.removed) ?? ''))
    if (removed) {
      seen.add(pointId)
      readings.push({ pointId, x: null, depth: null, removed: true })
      return
    }
    const rawX = String(pick(row, aliases.x) ?? '').trim()
    const rawDepth = String(pick(row, aliases.depth) ?? '').trim()
    if (!rawX || !rawDepth) {
      issues.push({ row: rowNumber, pointId, message: '横向偏移与台口深度需成对采用，已跳过。' }); return
    }
    const x = parseNumber(rawX)
    const depth = parseNumber(rawDepth)
    if (!Number.isFinite(x) || !Number.isFinite(depth)) {
      issues.push({ row: rowNumber, pointId, message: '横向偏移与台口深度需同时为有效数值，已跳过。' }); return
    }
    if (Math.abs(x) > 20 || depth < 0 || depth > 30) {
      issues.push({ row: rowNumber, pointId, message: '读数超出场地量程，已跳过。' }); return
    }
    seen.add(pointId)
    readings.push({ pointId, x: round(x), depth: round(depth), removed: false })
  })
  const sheet: MeasureSheet = {
    id: crypto.randomUUID(), fingerprint: fingerprintOf(parsed, readings), draftId: draft.id,
    crew: parsed.crew, submittedAt, importedAt, source: parsed.source, readings,
  }
  return { sheet, issues }
}

export function fingerprintOf(parsed: ParsedSheet, readings: MeasureReading[]) {
  // 指纹不含导入时间：同一张测量单重复导入得到同一指纹，避免覆盖已裁定摆位。
  const canonical = JSON.stringify({
    crew: parsed.crew, submittedAt: String(validTime(parsed.submittedAt) ?? parsed.submittedAt.trim()), source: parsed.source,
    readings: readings.slice().sort((a, b) => a.pointId.localeCompare(b.pointId)),
  })
  let hash = 2166136261
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16)
}

export function validTime(value?: string) {
  const time = Date.parse(value ?? '')
  return Number.isNaN(time) ? undefined : new Date(time).toISOString()
}

function byTime(a: string, b: string) {
  return Date.parse(a) - Date.parse(b)
}

function earlier(a: SubmittedReading, b: SubmittedReading) {
  return byTime(a.submittedAt, b.submittedAt) || byTime(a.importedAt, b.importedAt) || a.sheetId.localeCompare(b.sheetId)
}

export function samePair(a: Placement, b: Placement) {
  return round(a.x) === round(b.x) && round(a.depth) === round(b.depth)
}

function trackFor(point: DraftPoint, state: State, draft: Draft): PointTrack {
  const baseline: Placement = { x: point.x, depth: point.depth }
  const sheets = state.sheets.filter(sheet => sheet.draftId === draft.id)
  const crewReadings: SubmittedReading[] = []
  const fieldEvents: { sheet: MeasureSheet; reading: MeasureReading }[] = []

  for (const sheet of sheets) {
    for (const reading of sheet.readings) {
      if (reading.pointId !== point.pointId) continue
      if (sheet.source === 'field' || reading.removed) {
        fieldEvents.push({ sheet, reading })
      } else if (reading.x !== null && reading.depth !== null) {
        crewReadings.push({
          sheetId: sheet.id, crew: sheet.crew, submittedAt: sheet.submittedAt, importedAt: sheet.importedAt,
          source: 'crew', x: reading.x, depth: reading.depth,
        })
      }
    }
  }

  // 同一测量组多次交回时，先交的读数先用，后交的同组读数不覆盖。
  const perCrew = new Map<string, SubmittedReading>()
  for (const reading of crewReadings) {
    const current = perCrew.get(reading.crew)
    if (!current || earlier(reading, current) < 0) perCrew.set(reading.crew, reading)
  }
  const readings = [...perCrew.values()].sort(earlier)
  const primary = readings[0]
  // 两组摆位不同即争议；只有一组或两组一致时直接用先交读数。
  const conflict = readings.length > 1 && !readings.every(reading => samePair(reading, primary))

  // 现场多次改动以最后一次现场记录为准；同一张单重复导入已在导入时按指纹去重。
  const field = fieldEvents.slice().sort((a, b) =>
    byTime(b.sheet.submittedAt, a.sheet.submittedAt) || byTime(b.sheet.importedAt, a.sheet.importedAt))[0]
  const fieldPlacement: Placement = field
    ? { x: field.reading.x ?? baseline.x, depth: field.reading.depth ?? baseline.depth }
    : baseline
  const fieldChange: FieldChange | undefined = field ? {
    placement: fieldPlacement, removed: field.reading.removed, crew: field.sheet.crew,
    submittedAt: field.sheet.submittedAt, importedAt: field.sheet.importedAt, sheetId: field.sheet.id,
  } : undefined

  const resolution = state.resolutions[trackKey(draft.id, point.pointId)]
  // 现场记录为准：现场改摆位或撤点后，以现场记录覆盖读数与争议。
  const fieldWins = !!field

  const track: PointTrack = {
    pointId: point.pointId, name: point.name, group: point.group,
    baseline, status: 'pending', conflict, placement: { ...baseline }, source: 'pending',
    readings, ...(fieldChange ? { field: fieldChange } : {}),
  }

  if (fieldWins) {
    track.resolution = {
      pointId: point.pointId, draftId: draft.id, ...fieldPlacement, removed: field!.reading.removed,
      source: 'field', by: field!.sheet.crew, at: field!.sheet.importedAt,
      note: field!.reading.removed ? '现场撤点' : '现场改摆位',
    }
    if (field!.reading.removed) {
      track.status = 'removed'
      track.source = 'field'
      track.placement = { ...baseline }
    } else {
      track.status = 'resolved'
      track.source = 'field'
      track.placement = fieldPlacement
    }
    return track
  }

  if (resolution) {
    track.resolution = resolution
    track.source = resolution.source
    track.placement = { x: resolution.x, depth: resolution.depth }
    track.status = resolution.removed ? 'removed' : 'resolved'
    return track
  }

  if (conflict) {
    // 争议点退回补测前的底稿摆位，两组读数全部保留，等待现场裁定。
    track.status = 'conflict'
    return track
  }

  if (primary) {
    track.status = 'measured'
    track.source = 'reading'
    track.placement = { x: primary.x, depth: primary.depth }
    track.applied = primary
    return track
  }

  return track
}

export function trackKey(draftId: string, pointId: string) {
  return draftId + '::' + pointId
}

export function deriveTracks(state: State, draft = workingDraft(state)): PointTrack[] {
  return draft.points.map(point => trackFor(point, state, draft))
}

/** 演算使用合并后的摆位。撤点不删除底稿点位，仅从演算输入中排除。 */
export function effectiveItems(state: State) {
  const tracks = new Map(deriveTracks(state).map(track => [track.pointId, track]))
  const removed = new Set([...tracks.values()].filter(track => track.status === 'removed').map(track => track.pointId))
  return state.items.filter(item => !removed.has(item.id)).map(item => {
    const track = tracks.get(item.id)
    if (!track) return item
    return { ...item, values: { ...item.values, x: track.placement.x, depth: track.placement.depth } }
  })
}

export function trackLabel(track: PointTrack) {
  if (track.status === 'conflict') return '争议待裁定'
  return { measured: '已量回', pending: '待补测', resolved: '已裁定', removed: '现场撤点' }[track.status]
}

export const sourceLabel: Record<ResolutionSource | 'pending' | 'reading', string> = {
  reading: '先交读数',
  baseline: '底稿摆位',
  field: '现场记录',
  manual: '人工裁定',
  pending: '未定',
}

export function makeResolution(
  pointId: string, draftId: string, placement: Placement, source: ResolutionSource,
  by: string, note: string, extra: Partial<PointResolution> = {},
): PointResolution {
  return {
    pointId, draftId, x: round(placement.x), depth: round(placement.depth),
    source, by, at: new Date().toISOString(), note, ...extra,
  }
}
