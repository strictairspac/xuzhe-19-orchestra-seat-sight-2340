import type { Draft, Handoff, Snapshot } from './types'
import { draftCsv, draftJson } from '../domain/measure'
import { meta } from './workspace'

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const anchor = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportHandoff(run: Snapshot, handoff?: Handoff) {
  const text = JSON.stringify({ workspace: meta.title, run, handoff: handoff ?? null }, null, 2)
  download(meta.slug + '-' + run.id.slice(0, 8) + '.json', text, 'application/json;charset=utf-8')
}

export function draftText(draft: Draft, format: 'csv' | 'json') {
  return format === 'json' ? draftJson(draft) : draftCsv(draft)
}

export function exportDraft(draft: Draft, format: 'csv' | 'json') {
  const stamp = draft.at.slice(0, 10).replace(/-/g, '')
  if (format === 'json') {
    download(meta.slug + '-draft-' + stamp + '.json', draftText(draft, 'json'), 'application/json;charset=utf-8')
    return
  }
  download(meta.slug + '-draft-' + stamp + '.csv', draftText(draft, 'csv'), 'text/csv;charset=utf-8')
}
