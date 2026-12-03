import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  { key: 'kind', label: '点位类型', type: 'select', options: ['演员', '琴架'] },
  { key: 'x', label: '横向偏移', type: 'number', unit: 'm', min: -10, max: 10 },
  { key: 'depth', label: '台口深度', type: 'number', unit: 'm', min: 0, max: 14 },
  { key: 'height', label: '眼高 / 顶边', type: 'number', unit: 'm', min: 0.3, max: 2.5 },
  { key: 'width', label: '琴架半宽', type: 'number', unit: 'm', min: 0, max: 1.5 },
]

export const seedRecords: Item[] = [
  { id: 'S1', name: '第一小提琴', group: '前排', values: { kind: '演员', x: -1.35, depth: 2.1, height: 1.2, width: 0 }, note: '靠左外侧' },
  { id: 'S2', name: '第二小提琴', group: '后排', values: { kind: '演员', x: -1.38, depth: 4.2, height: 1.18, width: 0 }, note: '与中提琴共用右侧转身空间' },
  { id: 'S3', name: '中提琴', group: '后排', values: { kind: '演员', x: 1.45, depth: 4.05, height: 1.22, width: 0 }, note: '离台右边缘 1.6 米' },
  { id: 'S4', name: '大提琴', group: '前排', values: { kind: '演员', x: 1.1, depth: 2.3, height: 1.09, width: 0 }, note: '须保留尾柱与琴盒位置' },
  { id: 'S5', name: '单簧管', group: '后排', values: { kind: '演员', x: 0, depth: 4.7, height: 1.29, width: 0 }, note: '居中，谱架压低' },
  { id: 'M1', name: '木质左谱架', group: '障碍', values: { kind: '琴架', x: -0.75, depth: 2.6, height: 1.24, width: 0.22 }, note: '双页谱夹固定' },
  { id: 'M2', name: '木质右谱架', group: '障碍', values: { kind: '琴架', x: 0.78, depth: 2.6, height: 1.22, width: 0.24 }, note: '需预留翻谱动作' },
]
