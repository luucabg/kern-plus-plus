import { expect, it, vi } from 'vitest'
import { seal, unseal } from '../src/windows-vault.ts'

it.runIf(process.platform === 'win32')('protects UTF-8 credentials and fails closed on tampering or downgrade', () => {
  vi.stubEnv('KERN_WINDOWS_VAULT', '1')
  try {
    const sensitive = 'secret-fixture-東京'
    const encrypted = seal(sensitive)
    expect(encrypted).not.toContain('secret-fixture')
    expect(unseal(encrypted)).toBe(sensitive)
    expect(() => unseal(encrypted.slice(0, -8))).toThrow()
    expect(() => unseal(sensitive)).toThrow()
    vi.stubEnv('KERN_WINDOWS_VAULT', undefined)
    expect(() => unseal(encrypted)).toThrow()
  } finally { vi.unstubAllEnvs() }
})
