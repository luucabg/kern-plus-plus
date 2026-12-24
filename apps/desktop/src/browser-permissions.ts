/** Main owns policy storage. Transient grants and model decisions never go to disk. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import type { BrowserPolicy } from '@deepseek-ai/dsh-client-ui-sidebar-browser/types'

/** Check both the top-level site and the current page before each operation. */
export function allowedAddress(url: URL | null): url is URL {
  if (!url || url.username || url.password || !['https:', 'http:'].includes(url.protocol)) return false
  if (url.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return false
  if (/^(?:accounts\.google\.com|login\.microsoftonline\.com|auth\.openai\.com)\.?$/iu.test(url.hostname)) return false
  // Check client-side routes and escaped parameters as well as the server path.
  let address: string
  try { address = decodeURIComponent(url.pathname + url.search + url.hash) } catch { return false }
  return !/(?:^|[/?#])(?:log[-_]?in|sign[-_]?(?:in|up|out)|oauth2?|authorize|callback|logout|2fa|mfa)(?:[/?#&]|$)/iu.test(address)
    && !/(?:^|[/?#])(?:(?:change[-_]?|reset[-_]?)?password|checkout|payments?|billing|wallet|purchase)(?:[/?#&]|$)/iu.test(address)
    && !/[?#&](?:access[-_]?token|id[-_]?token|code|token|secret|password|api[-_]?key|session[-_]?id)=/iu.test(address)
    && !/[?#&](?:signature|auth|otp|key|refresh[-_]?token)=/iu.test(address)
}

const access = z.enum(['ask', 'session', 'allow', 'block'])
/** Canonical origins only. The same check applies to saved rules and new destinations. */
export const browserOrigin = z.string().max(512).refine((raw) => {
  const url = URL.parse(raw)
  return allowedAddress(url) && url.origin === raw && !url.hostname.includes('*')
})
const schema = z.strictObject({
  access, mode: z.enum(['observe', 'review', 'navigate']),
  sites: z.array(z.strictObject({ origin: browserOrigin, access })).max(256)
    .refine(rows => new Set(rows.map(row => row.origin)).size === rows.length),
})

/** A user must authorize each site once per conversation by default. */
export const defaultBrowserPolicy: BrowserPolicy = { access: 'session', mode: 'navigate', sites: [] }

/** One trusted desktop process writes the local origin list. Unknown settings fail closed. */
export class BrowserPermissions {
  private writing = false
  private constructor(private readonly file: string, public current: BrowserPolicy, public unavailable = false) {}

  /** Read without creating a file. Invalid data must never silently discard a block rule. */
  static async open(folder: string): Promise<BrowserPermissions> {
    const file = join(folder, 'browser-permissions.json')
    try {
      return new BrowserPermissions(file, schema.parse(JSON.parse(await readFile(file, 'utf8'))))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new BrowserPermissions(file, defaultBrowserPolicy)
      return new BrowserPermissions(file, { ...defaultBrowserPolicy, access: 'block' }, true)
    }
  }

  /** Reject invalid, overlapping or failed writes without publishing an uncommitted policy. */
  async save(value: unknown): Promise<void> {
    const next = schema.safeParse(value)
    if (!next.success || this.writing) throw new Error('Invalid or overlapping browser permission change.')
    this.writing = true
    try {
      await writeFileAtomic(this.file, JSON.stringify(next.data) + '\n', { mode: 0o600, dirMode: 0o700 })
      this.current = next.data
      this.unavailable = false
    } finally { this.writing = false }
  }
}
