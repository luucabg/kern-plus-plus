// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { AgentBar } from '../src/client/view/AgentBar.tsx'
import type { DesktopBrowserAgentState, DesktopBrowserControl } from '../src/types.ts'

afterEach(cleanup)

const origin = 'https://docs.example'
const session = 'chat'
const route = JSON.stringify(['a', 'b'])
const directory: ModelDirectoryState = {
  current: { provider: 'a', model: 'b' }, groups: [], routable: true, failures: [], pending: null, error: null, status: 'ready',
}
function bar(state: DesktopBrowserAgentState = { phase: 'off' }) {
  const decide = vi.fn(async (_choice: DesktopBrowserControl) => true)
  const props = { useRoute: () => directory, state, session, url: origin + '/docs/start', ready: true, visible: true, decide, children: null }
  return { ...render(<AgentBar {...props} />), decide, props }
}

it('presents the foreground origin without pre-approving access and withdraws it when hidden', () => {
  const { decide, rerender, props } = bar()
  expect(decide.mock.calls.map(call => call[0])).toEqual([{ kind: 'present', origin, session, route }])
  rerender(<AgentBar {...props} ready={false} />)
  expect(decide).toHaveBeenCalledTimes(1)
  rerender(<AgentBar {...props} visible={false} />)
  expect(decide).toHaveBeenLastCalledWith({ kind: 'hide' })
})

it('offers a model-initiated request with the configured mode and no timer', () => {
  const { decide } = bar({ phase: 'off', requestId: 'request', origin, mode: 'navigate', access: 'session' })
  expect(screen.getByRole('group', { name: 'Share tab' }).textContent).toContain(origin)
  expect(screen.queryByText(/15 minutes/u)).toBeNull()
  fireEvent.click(screen.getByRole('radio', { name: 'Observe only' }))
  fireEvent.click(screen.getByRole('button', { name: 'Share this tab' }))
  expect(decide).toHaveBeenLastCalledWith({ kind: 'share', origin, session, route, requestId: 'request', mode: 'observe' })
})

it('blocks sharing from the toolbar and dismisses a fresh access request on Escape', () => {
  const { decide, rerender, props } = bar({ phase: 'off', origin, access: 'block' })
  expect(screen.getByRole('button', { name: 'Share with agent' }).hasAttribute('disabled')).toBe(true)
  rerender(<AgentBar {...props} state={{ phase: 'off', origin, requestId: 'request', access: 'ask' }} />)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(decide).toHaveBeenLastCalledWith({ kind: 'stop' })
})
