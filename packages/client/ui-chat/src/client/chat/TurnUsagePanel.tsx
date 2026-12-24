/** Completed-Turn token usage action and its accounting details dialog. */

import { createPortal } from 'react-dom'
import { IconDatabaseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TurnTokenUsage } from '../contract/chat-nodes.ts'
import type { ChatViewSlotProps } from '../contract/slots.ts'
import { formatCacheHitPercent, formatExactTokens, formatTokens } from './token-format.ts'
import { useStatDialog } from './stat-dialog.ts'
import { formatDuration } from './StatsPills.tsx'
import { formatTokensPerSecond } from './message-chrome.ts'
import css from './TurnUsagePanel.module.css'
import dialogCss from './stat-dialog.module.css'

export interface TurnUsagePanelProps {
  usage: TurnTokenUsage
  /** The owning view's locale seat, passed down as a plain prop. */
  t: ChatViewSlotProps['t']
}

function formatCompactCount(value: number, t: ChatViewSlotProps['t']): string {
  return t('message.turnUsage.count', { count: formatTokens(value, t) })
}

function formatExactCount(value: number, t: ChatViewSlotProps['t']): string {
  return t('message.turnUsage.count', { count: formatExactTokens(value, t) })
}

/**
 * Turn-usage IconActions pill with a click-open Turn-usage details dialog.
 * @param props - Turn usage buckets and locale seat.
 * @returns The trigger and, while open, its portaled dialog anchored above the trigger.
 */
export function TurnUsagePanel({ usage, t }: TurnUsagePanelProps) {
  const { open, setOpen, rootRef, panelRef, anchorName } = useStatDialog()

  const label = t('message.turnUsage.consumed', { total: formatCompactCount(usage.totalTokens, t) })

  return (
    <span ref={rootRef} style={{ anchorName }} className={css.root}>
      <button
        type="button"
        className={css.trigger}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => { setOpen(!open) }}
      >
        <IconDatabaseOutlineRegular />
        <span className={css.label}>{label}</span>
      </button>
      {open && createPortal(
        <div
          ref={panelRef}
          className={dialogCss.panel}
          role="dialog"
          aria-label={t('message.turnUsage.title')}
          style={{ positionAnchor: anchorName }}
        >
          <div className={dialogCss.title}>
            <span className={dialogCss.titleLabel}>
              <IconDatabaseOutlineRegular />
              {t('message.turnUsage.title')}
            </span>
            <span className={dialogCss.titleValue}>{formatExactCount(usage.totalTokens, t)}</span>
          </div>
          <div className={dialogCss.titleRule} aria-hidden />
          <TurnUsageDetails usage={usage} t={t} />
        </div>,
        document.body,
      )}
    </span>
  )
}

function TurnUsageDetails({ usage, t }: TurnUsagePanelProps) {
  const { partial, timing } = usage
  const routes = usage.routes?.map(route => `${route.provider}/${route.model}`).join(', ') ?? ''
  const read = usage.cacheReadTokens ?? partial?.cacheReadTokens
  const write = usage.cacheWriteTokens ?? partial?.cacheWriteTokens
  const reasoning = usage.reasoningTokens ?? partial?.reasoningTokens
  const input = usage.totalTokens - usage.outputTokens
  // If known buckets already account for all input, the missing ones can only be zero.
  const accounted = input === usage.uncachedInputTokens + (read ?? 0) + (write ?? 0)
  const cacheHit = read !== undefined && (usage.cacheReadTokens !== undefined || accounted)
    ? formatCacheHitPercent(read, input, 1) : null
  const count = (tokens: number, exact: boolean): string => {
    const value = formatExactCount(tokens, t)
    return exact ? value : t('message.turnUsage.minimum', { tokens: value })
  }

  return (
    <dl className={dialogCss.details} data-turn-usage-details>
      {routes !== '' && (
        <>
          <dt>{t('message.turnUsage.model')}</dt>
          <dd className={dialogCss.route}>{routes}</dd>
        </>
      )}
      {cacheHit !== null && (
        <>
          <dt>{t('message.turnUsage.cacheHit')}</dt>
          <dd>{`${cacheHit}%`}</dd>
        </>
      )}
      <dt>{t('message.turnUsage.input')}</dt>
      <dd>{formatExactCount(usage.uncachedInputTokens, t)}</dd>
      {read !== undefined && (
        <>
          <dt>{t('message.turnUsage.cacheRead')}</dt>
          <dd>{count(read, accounted || usage.cacheReadTokens !== undefined)}</dd>
        </>
      )}
      {write !== undefined && (
        <>
          <dt>{t('message.turnUsage.cacheWrite')}</dt>
          <dd>{count(write, accounted || usage.cacheWriteTokens !== undefined)}</dd>
        </>
      )}
      <dt>{t('message.turnUsage.output')}</dt>
      <dd>
        {formatExactCount(usage.outputTokens, t)}
        {reasoning !== undefined && (
          <span className={dialogCss.reasoning}>
            {t('message.turnUsage.reasoning', { tokens: count(reasoning, usage.reasoningTokens !== undefined) })}
          </span>
        )}
      </dd>
      {timing !== undefined && (
        <>
          <dt>{t('message.turnUsage.wait')}</dt>
          <dd>{formatDuration(timing.waitMs, t)}</dd>
          <dt>{t('message.turnUsage.generation')}</dt>
          <dd>
            {t('message.turnUsage.durationAndSpeed', {
              duration: formatDuration(timing.streamMs, t),
              speed: t('message.tokensPerSecond', {
                tps: formatTokensPerSecond(usage.outputTokens / (timing.streamMs / 1_000)),
              }),
            })}
          </dd>
        </>
      )}
    </dl>
  )
}
