import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  { key: 'cueHeight', label: '提示点高度', type: 'number', unit: 'm', min: 0.5, max: 2.4 },
  { key: 'cueX', label: '提示点横向偏移', type: 'number', unit: 'm', min: -3, max: 3 },
  { key: 'angle', label: '最大建议偏角', type: 'number', unit: '°', min: 10, max: 85 },
  { key: 'clearance', label: '可见净空余量', type: 'number', unit: 'cm', min: 0, max: 35 },
]

export const scenarios: Scenario[] = [
  { name: '常规应答', description: '领奏提示保持在肩上，留出 4 厘米余量。', values: { cueHeight: 1.65, cueX: 0, angle: 48, clearance: 4 } },
  { name: '低位手势', description: '试排终段的腰间提示，复核两侧谱架。', values: { cueHeight: 0.92, cueX: 0, angle: 48, clearance: 4 } },
  { name: '领奏向左半步', description: '模拟提示点向左移动，并为竖谱夹保留 8 厘米。', values: { cueHeight: 1.37, cueX: -0.45, angle: 42, clearance: 8 } },
]
