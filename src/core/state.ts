import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import {
  activeDraft, createDraft, deriveTracks, effectiveItems, fingerprintOf, interpretSheet, makeResolution,
  parseSheetText, round, trackKey, workingDraft,
} from '../domain/measure'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { Item, Parameters, Placement, PointResolution, Role, State } from './types'

export type ImportResult = { message?: string; error?: string }

export function createWorkspace() {
  let current: State = readState() ?? {
    items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator',
    drafts: [], sheets: [], resolutions: {},
  }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    publishDraft() {
      if (current.role !== 'operator') return '请切换到录入员导出测量底稿。'
      if (!current.items.length) return '当前没有可导出的点位。'
      const last = activeDraft(current)
      // 底稿点位与摆位未变时继续使用同一份底稿，已合并的测量单和裁定不会丢失。
      if (last && JSON.stringify(last.points) === JSON.stringify(createDraft(current.items, last.at, last.id).points)) return ''
      return commit({ ...current, drafts: [...current.drafts, createDraft(current.items)] })
    },
    draft() {
      return workingDraft(current)
    },
    importSheet(text: string, fileName = '') {
      if (current.role !== 'operator') return { error: '请切换到录入员导入测量单。' }
      const draft = activeDraft(current)
      if (!draft) return { error: '请先在录入页面导出测量底稿，再导入测量单。' }
      const parsed = parseSheetText(text, fileName)
      if (!parsed.parsed) return { error: parsed.error ?? '测量单无法识别。' }
      if (parsed.parsed.draftId && parsed.parsed.draftId !== draft.id) {
        return { error: '这份测量单对应另一份底稿，请切换到对应底稿后再导入。' }
      }
      const { sheet, issues } = interpretSheet(parsed.parsed, draft, new Date().toISOString())
      if (!sheet.readings.length) {
        return { error: issues.length ? '测量单没有可用读数：' + issues[0].message : '测量单没有可用读数。' }
      }
      if (current.sheets.some(existing => existing.draftId === draft.id && existing.fingerprint === sheet.fingerprint)) {
        return { error: '这份测量单已经导入过，已裁定的摆位保持不变。' }
      }
      const error = commit({ ...current, sheets: [...current.sheets, sheet] })
      if (error) return { error }
      return {
        message: '已合并 ' + sheet.readings.length + ' 条读数（' + sheet.crew + '）。' +
          (issues.length ? ' ' + issues.length + ' 行需核对：' + issues.map(issue => '第 ' + issue.row + ' 行 ' + issue.message).join('；') : ''),
      }
    },
    addFieldRecord(pointId: string, x: number, depth: number, removed: boolean): ImportResult {
      if (current.role !== 'operator') return { error: '请切换到录入员补录现场记录。' }
      const draft = activeDraft(current)
      if (!draft) return { error: '请先在录入页面导出测量底稿。' }
      const point = draft.points.find(row => row.pointId === pointId)
      if (!point) return { error: '点位不在当前底稿中。' }
      if (!removed) {
        if (!Number.isFinite(x) || !Number.isFinite(depth)) return { error: '现场摆位的横向偏移与台口深度需成对填写。' }
        if (Math.abs(x) > 20 || depth < 0 || depth > 30) return { error: '现场读数超出场地量程。' }
      }
      const at = new Date().toISOString()
      const reading = removed
        ? { pointId, x: null, depth: null, removed: true }
        : { pointId, x: round(x), depth: round(depth), removed: false }
      const parsed = { crew: '现场记录', submittedAt: at, source: 'field' as const, draftId: draft.id, rows: [] }
      const sheet = {
        id: crypto.randomUUID(), fingerprint: fingerprintOf(parsed, [reading]), draftId: draft.id,
        crew: parsed.crew, submittedAt: at, importedAt: at, source: 'field' as const, readings: [reading],
      }
      const error = commit({ ...current, sheets: [...current.sheets, sheet] })
      if (error) return { error }
      return { message: removed ? '已记录现场撤点：' + point.name : '已记录现场改摆位：' + point.name }
    },
    resolve(pointId: string, choice: 'first' | 'second' | 'baseline', note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员裁定争议点。'
      const draft = activeDraft(current) ?? workingDraft(current)
      const track = deriveTracks(current, draft).find(row => row.pointId === pointId)
      if (!track) return '当前底稿没有这个点位。'
      if (track.field) return '这个点位已有现场记录，以现场记录为准。'
      if (!track.conflict) return '这个点位不是争议点，无需裁定。'
      const noteText = note.trim() || '现场裁定'
      let placement: Placement
      let source: 'reading' | 'baseline' | 'manual' = 'manual'
      let extra: Partial<PointResolution> = {}
      if (choice === 'baseline') {
        placement = track.baseline
        source = 'baseline'
      } else {
        const index = choice === 'second' ? 1 : 0
        const reading = track.readings[index]
        if (!reading) return '没有可采用的读数。'
        placement = { x: reading.x, depth: reading.depth }
        source = 'reading'
        extra = { reading }
      }
      const resolution = makeResolution(pointId, draft.id, placement, source, '复核员', noteText, extra)
      return commit({
        ...current,
        resolutions: { ...current.resolutions, [trackKey(draft.id, pointId)]: resolution },
      })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = effectiveItems(current).filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()

