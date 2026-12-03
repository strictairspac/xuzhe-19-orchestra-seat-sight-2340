<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { exportDraft } from '../core/exports'
import type { Role } from '../core/types'
import { rowTime } from '../core/workspace'
import { deriveTracks, workingDraft } from '../domain/measure'
import { useWorkspace, workspace } from '../store'
import TrackTable from './TrackTable.vue'

const app = useWorkspace()
const role = computed(() => app.state.role as Role)
const draft = computed(() => workingDraft(app.state))
const tracks = computed(() => deriveTracks(app.state, draft.value))
const hasPublished = computed(() => app.state.drafts.length > 0)
const sheets = computed(() => app.state.sheets.filter(sheet => sheet.draftId === draft.value.id).slice().reverse())
const message = ref('')
const problem = ref('')
const importing = ref(false)
const pending = computed(() => tracks.value.filter(track => track.status === 'pending' || track.status === 'conflict').length)
const fieldForm = reactive({ pointId: '', x: '', depth: '', removed: false })

function flash(result: { message?: string; error?: string }) {
  message.value = result.message ?? ''
  problem.value = result.error ?? ''
}

function saveDraft(format: 'csv' | 'json') {
  const error = workspace.publishDraft()
  if (error) { flash({ error }); return }
  exportDraft(workspace.draft(), format)
  flash({ message: '已导出 ' + format.toUpperCase() + ' 测量底稿，可交给两组带到现场。' })
}

async function importFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  if (!files.length) return
  importing.value = true
  message.value = ''
  problem.value = ''
  try {
    for (const file of files) {
      const text = await file.text()
      const result = workspace.importSheet(text, file.name)
      if (result.error) problem.value = (problem.value ? problem.value + ' ' : '') + file.name + '：' + result.error
      else message.value = (message.value ? message.value + ' ' : '') + result.message
    }
  } finally {
    importing.value = false
    input.value = ''
  }
}

function addFieldRecord() {
  const result = workspace.addFieldRecord(fieldForm.pointId, Number(fieldForm.x), Number(fieldForm.depth), fieldForm.removed)
  flash(result)
  if (!result.error) {
    fieldForm.pointId = ''
    fieldForm.x = ''
    fieldForm.depth = ''
    fieldForm.removed = false
  }
}

function resolve(pointId: string, choice: 'first' | 'second' | 'baseline', note: string) {
  const error = workspace.resolve(pointId, choice, note)
  flash(error ? { error } : { message: '已记录裁定，已裁定的摆位不会再被重试导入覆盖。' })
}
</script>

<template>
<section class="panel measure-panel">
  <div class="actions measure-head">
    <h2>测量底稿与离线测量单</h2>
    <StatusPill :tone="hasPublished ? 'good' : 'neutral'">{{ hasPublished ? '底稿已导出' : '底稿未导出' }}</StatusPill>
  </div>
  <p>先把当前 {{ draft.points.length }} 个点位导出为同一份底稿，两组离线测量。测量单交回后随到随导入，先交的读数先用。</p>
  <div class="actions action-row">
    <AppButton primary :disabled="role !== 'operator'" @click="saveDraft('csv')">导出底稿 CSV</AppButton>
    <AppButton :disabled="role !== 'operator'" @click="saveDraft('json')">导出底稿 JSON</AppButton>
    <label class="file-pick">
      <span class="app-button secondary" role="button">导入测量单</span>
      <input type="file" accept=".csv,.json,.txt,.tsv" multiple :disabled="role !== 'operator' || importing" @change="importFiles" />
    </label>
    <small v-if="importing">正在读取测量单…</small>
  </div>
  <p v-if="app.state.role !== 'operator'" class="hint">导出与导入测量单需要录入员身份。</p>
  <p v-if="message" class="notice" role="status">{{ message }}</p>
  <p v-if="problem" class="feedback" role="alert">{{ problem }}</p>

  <div v-if="sheets.length" class="sheet-list">
    <h3>已合并的测量单</h3>
    <ul>
      <li v-for="sheet in sheets" :key="sheet.id">
        <StatusPill :tone="sheet.source === 'field' ? 'warn' : 'neutral'">{{ sheet.source === 'field' ? '现场记录' : '测量组' }}</StatusPill>
        <span class="sheet-crew">{{ sheet.crew }}</span>
        <span>{{ sheet.readings.length }} 条读数</span>
        <small>交回 {{ rowTime(sheet.submittedAt) }} · 导入 {{ rowTime(sheet.importedAt) }}</small>
      </li>
    </ul>
  </div>
  <p v-else class="hint">还没有导入测量单。</p>

  <details class="field-entry">
    <summary>现场补录改摆位或撤点</summary>
    <form class="form-inline" novalidate @submit.prevent="addFieldRecord">
      <label class="field"><span>点位</span><select v-model="fieldForm.pointId" :disabled="role !== 'operator'">
        <option value="">选择点位</option>
        <option v-for="point in draft.points" :key="point.pointId" :value="point.pointId">{{ point.name }}（{{ point.pointId }}）</option>
      </select></label>
      <label class="field"><span>横向偏移 m</span><input v-model="fieldForm.x" type="number" step="any" :disabled="fieldForm.removed" /></label>
      <label class="field"><span>台口深度 m</span><input v-model="fieldForm.depth" type="number" step="any" :disabled="fieldForm.removed" /></label>
      <label class="field check-field"><span><input v-model="fieldForm.removed" type="checkbox" :disabled="role !== 'operator'" /> 现场撤点</span></label>
      <AppButton type="submit" :disabled="role !== 'operator' || !fieldForm.pointId">记入现场记录</AppButton>
    </form>
    <small>现场记录以现场为准，优先于两组读数；横向偏移与台口深度需成对填写。</small>
  </details>
</section>

<section class="panel measure-panel">
  <div class="actions measure-head">
    <h2>点位合并结果</h2>
    <StatusPill :tone="pending ? 'warn' : 'good'">{{ pending ? pending + ' 个点位待处理' : '全部已处理' }}</StatusPill>
  </div>
  <p>同一测量组多次交回时以先交的读数为准；两组摆位不一致时只把该点退回补测前的底稿摆位，保留两组读数供现场裁定。</p>
  <TrackTable :tracks="tracks" :role="role" @resolve="resolve" />
</section>
</template>
