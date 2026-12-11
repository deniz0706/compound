import { useState, type PointerEvent as ReactPointerEvent } from 'react'

export interface ChartPoint { timestamp: number; value: number }

interface Props {
  points: ChartPoint[]
  ariaLabel: string
  formatValue: (value: number) => string
  height?: number
}

const WIDTH = 320

export function AssetValueChart({ points, ariaLabel, formatValue, height = 120 }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  if (points.length < 2) return <div className="asset-chart-empty">Grafik için yeterli veri yok.</div>

  const first = points[0].timestamp
  const last = points[points.length - 1].timestamp
  const span = Math.max(1, last - first)
  const values = points.map(point => point.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pad = (max - min) * 0.08 || Math.max(1e-9, Math.abs(max) * 0.02)
  const low = min - pad
  const high = max + pad
  const x = (timestamp: number) => ((timestamp - first) / span) * (WIDTH - 4) + 2
  const y = (value: number) => height - 4 - ((value - low) / (high - low)) * (height - 8)
  const line = points.map(point => x(point.timestamp).toFixed(1) + ',' + y(point.value).toFixed(1)).join(' ')
  const area = '2,' + (height - 2) + ' ' + line + ' ' + (WIDTH - 2) + ',' + (height - 2)
  const baseline = values.find(value => value > 0) ?? values[0]
  const trend = values[values.length - 1] >= baseline ? 'up' : 'down'
  const active = hover !== null && hover < points.length ? points[hover] : null

  const onMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    const target = first + ratio * span
    let best = 0
    let bestDistance = Number.POSITIVE_INFINITY
    points.forEach((point, index) => {
      const distance = Math.abs(point.timestamp - target)
      if (distance < bestDistance) { best = index; bestDistance = distance }
    })
    setHover(best)
  }

  return <figure className={'asset-chart ' + trend}>
    <div className="asset-chart-tooltip" aria-live="polite">
      {active
        ? <><b>{formatValue(active.value)}</b><small>{new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(active.timestamp))}</small></>
        : <small>Değeri görmek için grafiğe dokun veya üzerinde gezin.</small>}
    </div>
    <svg viewBox={'0 0 ' + WIDTH + ' ' + height} role="img" aria-label={ariaLabel} preserveAspectRatio="none" style={{ touchAction: 'pan-y' }}
      onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
      <polygon points={area} fill="currentColor" opacity="0.12" />
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {active && <>
        <line x1={x(active.timestamp)} x2={x(active.timestamp)} y1="2" y2={height - 2} stroke="currentColor" strokeWidth="1" opacity="0.4" vectorEffect="non-scaling-stroke" />
        <circle cx={x(active.timestamp)} cy={y(active.value)} r="3.5" fill="currentColor" />
      </>}
    </svg>
    <figcaption><small>En düşük {formatValue(min)}</small><small>En yüksek {formatValue(max)}</small></figcaption>
  </figure>
}
