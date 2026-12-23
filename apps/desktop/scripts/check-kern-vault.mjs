/** Smoke-test the actual Electron host ABI without touching the application profile or the desktop. */
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const vault = new URL('../../../packages/credentials/credentials-local/src/windows-vault.ts', import.meta.url)
if (process.platform === 'win32') {
  execFileSync(createRequire(import.meta.url)('electron'), ['--input-type=module', '-e', `
    import { seal, unseal } from '${vault.href}'
    import assert from 'node:assert/strict'
    const fixture = 'isolated-test-東京'.repeat(100)
    const protectedText = seal(fixture)
    assert.ok(!protectedText.includes('isolated-test'))
    assert.equal(unseal(protectedText), fixture)
    assert.throws(() => unseal(protectedText.slice(0, -12)))
    console.log('PASS Windows vault under Electron ' + process.versions.electron)
  `], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', KERN_WINDOWS_VAULT: '1' }, stdio: 'inherit' })
}
