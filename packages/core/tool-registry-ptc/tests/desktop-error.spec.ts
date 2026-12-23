/** Model-facing tool failures should not leak local installation paths. */
import { expect, it, vi } from 'vitest'
import { CodeRunFailedError } from '../src/errors.ts'

it('keeps actionable diagnostics while dropping private desktop stack paths', () => {
  const diagnostic = [
    'ToolCallError: OBSERVE_ONLY: input blocked',
    '    at bindingFailure (file:///C:/Profiles/Test%20Name/local/lib/process.js:1160:22)',
    '    at async Object.action (file:///home/test/dir name/bridge.js:464:72)',
    '    at async C:\\Profiles\\Private Folder\\.ptc-repl-7.js:1:294',
    '    at run (node:internal/mod:1:6)',
    '    at async /home/test/.ptc-repl-3.js:1:49',
  ].join('\n')
  try {
    vi.stubEnv('KERN_DESKTOP', '1')
    const message = new CodeRunFailedError(diagnostic).message
    expect(message).not.toMatch(/Profiles|Private Folder|home\/test|file:\/\/\//u)
    expect(message).toContain('OBSERVE_ONLY')
    expect(message).toContain('process.js:1160:22')
    expect(message).toContain('.ptc-repl-7.js:1:294')
    expect(message).toContain('node:internal/mod:1:6')
    vi.stubEnv('KERN_DESKTOP', undefined)
    expect(new CodeRunFailedError(diagnostic).message).toBe(diagnostic)
  } finally { vi.unstubAllEnvs() }
})
