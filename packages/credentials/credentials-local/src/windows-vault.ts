/** Encrypt the complete credentials document with DPAPI, scoped to the current Windows user. */
import { createRequire } from 'node:module'

const prefix = 'kern-dpapi-v1:'

function bind() {
  const koffi = createRequire(import.meta.url)('koffi') as typeof import('koffi')['default']
  const crypt = koffi.load('crypt32.dll')
  const kernel = koffi.load('kernel32.dll')
  const blob = koffi.struct({ cbData: 'uint32_t', pbData: 'void *' })
  const args = [koffi.pointer(blob), 'void *', 'void *', 'void *', 'void *', 'uint32_t', koffi.out(koffi.pointer(blob))]
  const protect = crypt.func('__stdcall', 'CryptProtectData', 'int', args)
  const unprotect = crypt.func('__stdcall', 'CryptUnprotectData', 'int', args)
  // Electron's V8 memory cage forbids external ArrayBuffers. Copy into a V8-owned buffer.
  const copy = kernel.func('__stdcall', 'RtlMoveMemory', 'void', ['void *', 'void *', 'size_t'])
  const zero = kernel.func('__stdcall', 'RtlZeroMemory', 'void', ['void *', 'size_t'])
  const free = kernel.func('__stdcall', 'LocalFree', 'void *', ['void *'])
  return (input: Buffer, decrypt: boolean): Buffer => {
    const output = { cbData: 0, pbData: null }
    const transform = decrypt ? unprotect : protect
    try {
      // CRYPTPROTECT_UI_FORBIDDEN. No machine-wide key or plaintext fallback.
      if (!transform({ cbData: input.length, pbData: input }, null, null, null, null, 1, output)) {
        throw new Error('Windows could not unlock the Kern++ credential store')
      }
      try {
        const result = Buffer.alloc(output.cbData)
        copy(result, output.pbData, output.cbData)
        return result
      } finally {
        zero(output.pbData, output.cbData)
        free(output.pbData)
      }
    } finally { input.fill(0) }
  }
}

let transform: ReturnType<typeof bind> | undefined

/** @param text - plaintext document. @returns a current-user-only envelope on Kern++ for Windows. */
export function seal(text: string): string {
  if (process.platform !== 'win32' || process.env['KERN_WINDOWS_VAULT'] !== '1') return text
  transform ??= bind()
  return prefix + transform(Buffer.from(text), false).toString('base64')
}

/** @param text - on-disk bytes. @returns decoded text or a failure before any migration can write. */
export function unseal(text: string): string {
  if (!text.startsWith(prefix)) {
    if (process.platform === 'win32' && process.env['KERN_WINDOWS_VAULT'] === '1') {
      throw new Error('Expected an encrypted Kern++ credential store')
    }
    return text
  }
  if (process.platform !== 'win32' || process.env['KERN_WINDOWS_VAULT'] !== '1') throw new Error('Use Kern++ to unlock these credentials')
  transform ??= bind()
  const clear = transform(Buffer.from(text.slice(prefix.length), 'base64'), true)
  try { return clear.toString('utf8') } finally { clear.fill(0) }
}
