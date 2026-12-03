import type { Finding, Item, Parameters, Result } from '../core/types'

function point(item: Item) {
  return {
    item, x: Number(item.values.x), depth: Number(item.values.depth),
    height: Number(item.values.height), width: Number(item.values.width),
  }
}

export function evaluate(items: Item[], parameters: Parameters): Result {
  const cueDepth = 0.5
  const cueX = Number(parameters.cueX)
  const cueHeight = Number(parameters.cueHeight)
  const minClearance = Number(parameters.clearance)
  const maxAngle = Number(parameters.angle)
  const stands = items.filter(item => item.values.kind === '琴架').map(point)
  const seats = items.filter(item => item.values.kind === '演员').map(point)
  const seen = seats.map(seat => {
    const angle = Math.atan2(Math.abs(seat.x - cueX), Math.max(.01, seat.depth - cueDepth)) * 180 / Math.PI
    const crossings = stands.flatMap(stand => {
      if (stand.depth <= cueDepth || stand.depth >= seat.depth) return []
      const ratio = (stand.depth - cueDepth) / (seat.depth - cueDepth)
      const xAtStand = cueX + ratio * (seat.x - cueX)
      if (Math.abs(xAtStand - stand.x) > stand.width) return []
      const gap = (cueHeight + ratio * (seat.height - cueHeight) - stand.height) * 100
      return [{ stand, gap }]
    }).sort((a, b) => a.gap - b.gap)
    const nearest = crossings[0]
    const blocked = nearest && nearest.gap < minClearance
    const wrongAngle = angle > maxAngle || seat.depth <= cueDepth
    const warnings = [blocked ? nearest.stand.item.name + '净空 ' + nearest.gap.toFixed(1) + ' cm' : '', wrongAngle ? '偏角或纵深超出建议' : ''].filter(Boolean)
    const finding: Finding = {
      id: seat.item.id, title: seat.item.name,
      detail: warnings.length ? warnings.join('，') : nearest ? nearest.stand.item.name + '上方通过' : '视线未穿过琴架横向范围',
      value: warnings.length ? '需调整' : '清晰', tone: warnings.length ? 'warn' : 'good',
    }
    return { angle, finding, seat }
  })
  const count = seen.filter(row => row.finding.tone === 'warn').length
  return {
    headline: !seats.length ? '没有演员座位' : count ? count + ' 个座位需调整' : '所有入选座位视线清晰',
    summary: '以领奏提示点为起点，分别检查演员眼高连线和琴架交点。横向偏角用于补充判断。',
    metrics: [
      { label: '演员座位', value: String(seats.length), detail: '纳入本轮检查' },
      { label: '琴架点位', value: String(stands.length), detail: '按纵深检查交点' },
      { label: '待调整', value: String(count), detail: '净空或偏角未过线' },
    ],
    findings: seen.map(row => row.finding),
    plot: { title: '各座位相对提示点的偏角', unit: '°', variant: 'range', marks: seen.map(row => ({ label: row.seat.item.name, value: row.angle, limit: maxAngle })) },
  }
}
