import { expect, it, vi } from 'vitest'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { DesktopInterrupt } from '../src/desktop-interrupt.ts'

it('stops only turns using Computer Use, including the gap between native actions', () => {
  const publish = vi.fn()
  const turns = new DesktopInterrupt(publish)
  const a = { cancel: vi.fn() } as unknown as Agent
  const b = { cancel: vi.fn() } as unknown as Agent
  const signal = turns.begin(a)
  expect(turns.begin(a)).toBe(signal)
  turns.begin(b)
  expect(publish.mock.calls).toEqual([[true]])
  turns.finish(b)
  turns.stop()
  expect(signal.aborted).toBe(true)
  expect(a.cancel).toHaveBeenCalledWith({ kind: 'user' }, { keepInbox: true })
  expect(b.cancel).not.toHaveBeenCalled()
  expect(turns.begin(a).aborted).toBe(true)
  turns.finish(a)
  expect(publish.mock.calls).toEqual([[true], [false]])
  expect(turns.begin(a).aborted).toBe(false)
  turns.dispose()
  expect(publish).toHaveBeenLastCalledWith(false)
})
