import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import AuthorizationService from '@deepseek-ai/dsh-authorization'
import LocalCredentialProvider from '@deepseek-ai/dsh-credentials-local'
import { credentialStoreFrom, authContextFrom, recordKeyFor } from '../src/auth.ts'
import { registerPiAiFlows } from '../src/login.ts'

it('starts the genuine ChatGPT PKCE listener and cancels before opening the browser', async () => {
  const ctx = new Context()
  const controller = new AbortController()
  const home = await mkdtemp(join(tmpdir(), 'kern-login-test-'))
  let validated = false
  try {
    await ctx.plugin(LocalCredentialProvider, { path: join(home, '.credentials.yaml'), watch: false })
    await ctx.plugin(AuthorizationService)
    registerPiAiFlows(ctx, { credentials: credentialStoreFrom(ctx), authContext: authContextFrom(ctx) })
    const key = recordKeyFor('openai')
    const result = await ctx.authorization.begin({ key, method: 'oauth',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
      interaction: {
        notify({ url }) {
          if (!url) return
          const page = new URL(url)
          validated = page.origin === 'https://auth.openai.com' && page.searchParams.get('agent_name_hint') === 'Kern++'
            && page.searchParams.get('code_challenge_method') === 'S256'
          setTimeout(() => { controller.abort() }, 20)
        },
        prompt: prompt => new Promise<string>((_, reject) => {
          prompt.signal?.addEventListener('abort', () => { reject(new Error('Cancelled')) }, { once: true })
        }),
      },
    })
    expect(validated).toBe(true)
    expect(result.status).toBe('cancelled')
    expect(await ctx.credentials.readRecord(key)).toBeUndefined()
  } finally {
    controller.abort()
    await ctx.fiber.dispose()
    await rm(home, { recursive: true, force: true })
  }
}, 8500)
