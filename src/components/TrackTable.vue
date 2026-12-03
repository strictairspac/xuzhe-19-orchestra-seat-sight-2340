<script setup lang="ts">
import { reactive } from 'vue'
import type { PointTrack, Role, Tone } from '../core/types'
import { numberLabel, rowTime } from '../core/workspace'
import { sourceLabel, trackLabel } from '../domain/measure'

const props = defineProps<{ tracks: PointTrack[]; role: Role }>()
const emit = defineEmits<{
  resolve: [pointId: string, choice: 'first' | 'second' | 'baseline', note: string]
}>()

const notes = reactive<Record<string, string>>({})

function toneOf(track: PointTrack): Tone {
  if (track.status === 'conflict' || track.status === 'pending') return 'warn'
  if (track.status === 'removed') return 'neutral'
  return 'good'
}

function canResolve(track: PointTrack) {
  // 现场记录已经定案的摆位不再由人工在页面上覆盖；争议点没有现场记录时才需裁定。
  return props.role === 'reviewer' && !track.field && track.status !== 'removed' && track.conflict
}

function choose(track: PointTrack, choice: 'first' | 'second' | 'baseline') {
  emit('resolve', track.pointId, choice, notes[track.pointId] ?? '')
}

function pair(x: number, depth: number) {
  return numberLabel(x) + ' m / ' + numberLabel(depth) + ' m'
}
</script>

<template>
<div v-if="!tracks.length" class="empty">底稿还没有点位。请先在座位与琴架中录入点位。</div>
<ol v-else class="track-list">
  <li v-for="track in tracks" :key="track.pointId" class="track-card" :data-status="track.status">
    <header class="track-head">
      <div><h3>{{ track.name }}</h3><small>{{ track.group }} · {{ track.pointId }}</small></div>
      <StatusPill :tone="toneOf(track)">{{ trackLabel(track) }}</StatusPill>
    </header>
    <dl class="track-facts">
      <div><dt>底稿摆位</dt><dd>{{ pair(track.baseline.x, track.baseline.depth) }}</dd></div>
      <div><dt>当前采用</dt><dd><strong>{{ pair(track.placement.x, track.placement.depth) }}</strong><small>{{ sourceLabel[track.source] }}</small></dd></div>
      <div v-if="track.resolution"><dt>判定记录</dt><dd><small>{{ track.resolution.note }} · {{ track.resolution.by }}</small></dd></div>
    </dl>
    <ul v-if="track.readings.length" class="reading-list">
      <li v-for="(reading, index) in track.readings" :key="reading.sheetId">
        <span class="reading-index">{{ index === 0 ? '先交' : '后交' }}</span>
        <span class="reading-crew">{{ reading.crew }}</span>
        <span class="reading-pair">{{ pair(reading.x, reading.depth) }}</span>
        <small>{{ rowTime(reading.submittedAt) }}</small>
        <span v-if="track.applied?.sheetId === reading.sheetId && track.status === 'measured'" class="reading-mark">采用中</span>
      </li>
    </ul>
    <p v-else class="reading-empty">还没有交回读数。</p>
    <p v-if="track.field" class="field-note">
      现场记录（{{ track.field.crew }} · {{ rowTime(track.field.submittedAt) }}）：{{ track.field.removed ? '撤除此点' : pair(track.field.placement.x, track.field.placement.depth) }}
    </p>
    <p v-if="track.status === 'conflict'" class="feedback" role="note">两组读数不一致，已退回底稿摆位，两组读数保留待现场裁定。</p>
    <div v-if="canResolve(track)" class="track-actions">
      <input v-model="notes[track.pointId]" class="note-input" placeholder="裁定说明（可选）" />
      <AppButton v-for="(reading, index) in track.readings" :key="'take-' + reading.sheetId" class="small-button"
        @click="choose(track, index === 0 ? 'first' : 'second')">采用{{ reading.crew }}读数</AppButton>
      <AppButton class="small-button" @click="choose(track, 'baseline')">退回底稿摆位</AppButton>
    </div>
  </li>
</ol>
</template>
