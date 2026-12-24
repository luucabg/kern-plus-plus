// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'
import { TurnUsagePanel } from '../src/client/chat/TurnUsagePanel.tsx'
import type { TurnTokenUsage } from '../src/client/contract/chat-nodes.ts'
import { en } from '../src/client/locale.ts'

const t = makeTranslate(en, commonEn)

afterEach(cleanup)

describe('TurnUsagePanel', () => {
  it('shows a lower bound and coverage without rounding up or inferring rates for missing attempts', () => {
    const view = render(<TurnUsagePanel usage={{
      attempts: 21, measured: 18,
      minimum: { uncachedInputTokens: 5_085, cacheReadTokens: 5_000, outputTokens: 5_800, totalTokens: 15_885, reasoningTokens: 42 },
    }} t={t} />)
    const trigger = view.getByRole('button')
    expect(trigger.textContent).toBe('Usage ≥ 15,885 tok')
    fireEvent.click(trigger)
    const details = view.getByRole('dialog').textContent
    expect(details).toContain('≥ 15,885 tok')
    expect(details).toContain('Usage reported18 of 21 attempts')
    expect(details).toContain('Uncached input≥ 5,085 tok')
    expect(details).toContain('Cached input≥ 5,000 tok')
    expect(details).toContain('Output≥ 5,800 tok (≥ 42 tok reasoning)')
    expect(details).not.toContain('Cache hit')
    expect(details).not.toContain('Generation')
    expect(details).not.toContain('tok/s')
  })

  it('shows an icon-and-total pill and opens the usage dialog on click', () => {
    const usage: TurnTokenUsage = {
      uncachedInputTokens: 5_060,
      cacheReadTokens: 4_940,
      cacheWriteTokens: 0,
      outputTokens: 5_800,
      reasoningTokens: 42,
      totalTokens: 15_800,
      routes: [{ provider: 'deepseek', model: 'deepseek-chat' }],
    }
    const view = render(<TurnUsagePanel usage={usage} t={t} />)

    const trigger = view.getByRole('button')
    expect(trigger.textContent).toBe('Usage 15.8K tok')
    expect(trigger.getAttribute('aria-label')).toBe('Usage 15.8K tok')
    expect(trigger.querySelector('svg')).not.toBeNull()
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(view.queryByRole('dialog')).toBeNull()

    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const dialog = view.getByRole('dialog')
    expect(dialog.getAttribute('aria-label')).toBe('Turn usage')
    // Portaled out of the trigger's row, with a heading row carrying the total.
    expect(dialog.parentElement).toBe(document.body)
    expect(dialog.firstChild?.textContent).toBe('Turn usage15,800 tok')
    const details = dialog.querySelector('[data-turn-usage-details]') as HTMLElement
    expect(details).toBeTruthy()
    expect(details.textContent).toContain('Provider / modeldeepseek/deepseek-chat')
    expect(details.textContent).toContain('Cache hit49.4%')
    expect(details.textContent).toContain('Uncached input5,060 tok')
    expect(details.textContent).toContain('Cached input4,940 tok')
    expect(details.textContent).toContain('Cache write0 tok')
    expect(details.textContent).toContain('Output5,800 tok (42 tok reasoning)')
    expect(details.textContent).not.toContain('Total')
  })

  it('distinguishes partial counter readings from exact counts and separates waiting from generation', () => {
    const view = render(<TurnUsagePanel usage={{
      uncachedInputTokens: 900, outputTokens: 600, totalTokens: 2_500,
      partial: { cacheReadTokens: 900, cacheWriteTokens: 12, reasoningTokens: 301 },
      timing: { waitMs: 2_500, streamMs: 30_000 },
    }} t={t} />)
    fireEvent.click(view.getByRole('button'))
    const details = view.getByRole('dialog').textContent
    expect(details).toContain('Output600 tok (≥ 301 tok reasoning)')
    expect(details).toContain('Cached input≥ 900 tok')
    expect(details).toContain('Cache write≥ 12 tok')
    expect(details).not.toContain('Cache hit')
    expect(details).toContain('Waiting for output2.5s')
    expect(details).toContain('Generation30s')
    expect(details).toContain('20 tok/s')
  })

  it('shows a cache hit only when the observed buckets account for the entire prompt', () => {
    const view = render(<TurnUsagePanel usage={{
      uncachedInputTokens: 500, outputTokens: 40, totalTokens: 1_040,
      partial: { cacheReadTokens: 500 },
    }} t={t} />)
    fireEvent.click(view.getByRole('button'))
    const details = view.getByRole('dialog').textContent
    expect(details).toContain('Cache hit50%')
    expect(details).toContain('Cached input500 tok')
    expect(details).not.toContain('≥')
    expect(details).not.toContain('Generation')
  })

  it('omits unavailable optional facts instead of inventing values', () => {
    const usage: TurnTokenUsage = {
      uncachedInputTokens: 120,
      outputTokens: 30,
      totalTokens: 150,
    }
    const view = render(<TurnUsagePanel usage={usage} t={t} />)

    const trigger = view.getByRole('button')
    expect(trigger.textContent).toBe('Usage 150 tok')
    fireEvent.click(trigger)
    expect(view.queryByText('Provider / model')).toBeNull()
    expect(view.queryByText('Cache hit')).toBeNull()
    expect(view.queryByText('Cached input')).toBeNull()
    expect(view.queryByText('Cache write')).toBeNull()
    expect(view.queryByText(/reasoning/)).toBeNull()
  })

  it('keeps a partial cache hit below 100 in the dialog and closes on Escape or outside pointerdown', () => {
    const usage: TurnTokenUsage = {
      uncachedInputTokens: 1,
      cacheReadTokens: 999,
      outputTokens: 100,
      totalTokens: 1_100,
    }
    const view = render(<TurnUsagePanel usage={usage} t={t} />)
    const trigger = view.getByRole('button')
    // The pill carries the compact total; cache-hit rate and exact token
    // counts stay in the dialog.
    expect(trigger.textContent).toBe('Usage 1.1K tok')

    fireEvent.click(trigger)
    const dialog = view.getByRole('dialog')
    expect(dialog.textContent).toContain('Cache hit99.9%')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(view.queryByRole('dialog')).toBeNull()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(trigger)
    // A pointerdown inside the panel keeps it open; one outside closes it.
    fireEvent.pointerDown(view.getByRole('dialog'))
    expect(view.queryByRole('dialog')).toBeTruthy()
    fireEvent.pointerDown(document.body)
    expect(view.queryByRole('dialog')).toBeNull()
  })

  it('closes on an outside click without pointerdown, as keyboard activation elsewhere fires', () => {
    const view = render(<TurnUsagePanel usage={{ uncachedInputTokens: 1, outputTokens: 1, totalTokens: 2 }} t={t} />)
    fireEvent.click(view.getByRole('button'))
    fireEvent.click(view.getByRole('dialog'))
    expect(view.queryByRole('dialog')).toBeTruthy()
    fireEvent.click(document.body)
    expect(view.queryByRole('dialog')).toBeNull()
  })
})
