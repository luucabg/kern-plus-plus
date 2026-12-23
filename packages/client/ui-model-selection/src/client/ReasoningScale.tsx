/** A local preview over the ordered levels advertised by the selected route. */
import { useState, type CSSProperties, type ReactNode } from 'react'
import css from './ReasoningScale.module.css'

export interface ReasoningStop {
  effort: string
  label: string
}

const rank = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']

/** Binary choices, provider defaults and unordered custom options remain explicit menu items. */
export function reasoningStops(choices: readonly { effort?: string | undefined; label: string }[]): ReasoningStop[] {
  const stops: ReasoningStop[] = []
  let previous = -1
  for (const { effort, label } of choices) {
    if (effort === undefined || effort === 'off') continue
    const index = rank.indexOf(effort)
    if (index <= previous) return []
    previous = index
    stops.push({ effort, label })
  }
  return stops.length < 3 ? [] : stops
}

interface ReasoningScaleProps {
  stops: readonly ReasoningStop[]
  current: string | undefined
  preview: string | undefined
  disabled: boolean
  choose: (value: string) => void
}

const dots = [[7, 7], [18, 12], [34, 3], [51, 10], [66, 6], [84, 11], [92, 4], [113, 9], [127, 5],
  [143, 13], [161, 6], [173, 10], [186, 4], [207, 11], [223, 6], [239, 4], [242, 12], [259, 8]] as const
const stars = [[24, 6, 3], [44, 9, 2.4], [71, 10, 4], [100, 8, 2.6], [133, 8, 4.5],
  [157, 11, 2.4], [179, 6, 3.2], [196, 9, 3.8], [228, 10, 3], [251, 6, 4]] as const

/** Keep the SVG static. CSS moves the fill and thumb without a JS animation loop. */
const sky = (
  <svg width="100%" height="100%" viewBox="0 0 266 16" preserveAspectRatio="none" fill="white" aria-hidden="true">
    {dots.map(([x, y], i) => <circle key={x} cx={x} cy={y} r={i % 3 === 0 ? 1 : .65} opacity={i % 2 ? .82 : .56} />)}
    {stars.map(([x, y, radius], i) => (
      <path key={x} className={i % 2 ? css.near : css.far} transform={`translate(${x} ${y}) scale(${radius})`}
        d="M0 -1Q.12 -.14 1 0Q.12 .14 0 1Q-.12 .14 -1 0Q-.12 -.14 0 -1" />
    ))}
  </svg>
)

/** Commit once on release or Enter. Scrubbing never writes a setting or calls a provider. */
export function ReasoningScale({ stops, current, preview, disabled, choose }: ReasoningScaleProps): ReactNode {
  const [draft, setDraft] = useState<number>()
  const reference = stops.findIndex(level => level.effort === (preview ?? current))
  const value = draft ?? reference
  const stop = stops[value]
  const commit = (index: number): void => {
    setDraft(undefined)
    const selection = stops[index]
    if (selection && !disabled) choose(selection.effort)
  }
  if (stops.length === 0) return null
  return (
    <div className={css.control} data-empty={!stop} style={{ '--extent': Math.max(0, value) / (stops.length - 1) } as CSSProperties}>
      <div className={css.heading}>
        <strong>Reasoning</strong>
        <span>{stop?.label ?? (current === 'off' ? 'Off' : 'Provider default')}</span>
      </div>
      <div className={css.track}>
        <div className={css.tube} aria-hidden="true"><div className={css.fill}>{sky}</div></div>
        <div className={css.position} aria-hidden="true"><span className={css.thumb} /></div>
        <input aria-label="Reasoning effort" aria-valuetext={stop?.label ?? (current === 'off' ? 'Off' : 'Provider default')}
          type="range" min={0} max={stops.length - 1} step={1} value={Math.max(0, value)} disabled={disabled}
          onChange={event => { setDraft(event.currentTarget.valueAsNumber) }}
          onPointerUp={event => { commit(event.currentTarget.valueAsNumber) }}
          onPointerCancel={() => { setDraft(undefined) }}
          onBlur={() => { setDraft(undefined) }}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              commit(event.currentTarget.valueAsNumber)
            }
            if (event.key.startsWith('Arrow')) event.stopPropagation()
          }} />
      </div>
    </div>
  )
}
