// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { workspaceRecovery } from '../src/workspace-recovery.ts'

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

it('recovers a persistently empty workspace once on relaunch without disturbing a healthy or booting view', () => {
  vi.useFakeTimers()
  const reload = vi.fn()
  const recover = workspaceRecovery(document, reload)
  const root = document.createElement('div')
  root.id = 'root'
  document.body.append(root)
  recover()
  root.append(document.createElement('main'))
  vi.runAllTimers()
  recover()
  vi.runAllTimers()
  expect(reload).not.toHaveBeenCalled()
  root.replaceChildren()
  recover()
  recover()
  vi.runAllTimers()
  expect(reload).toHaveBeenCalledOnce()
  root.remove()
  recover()
  vi.runAllTimers()
  expect(reload).toHaveBeenCalledOnce()
})
