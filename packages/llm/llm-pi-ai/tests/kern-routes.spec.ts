import { afterEach, expect, it, vi } from 'vitest'
import { resolveProfiles } from '../src/config.ts'
import { verifyVultrPrice } from '../src/vultr.ts'

afterEach(() => { vi.unstubAllGlobals() })

it('keeps ChatGPT on Responses without ambient API key fallback', () => {
  const account = resolveProfiles({ openai: { chatGPTOnly: true } }).get('openai')
  expect(account?.piProvider?.auth.oauth?.loginLabel).toBe('Sign in with ChatGPT')
  expect(account?.piProvider?.auth.apiKey).toBeUndefined()
  expect(() => resolveProfiles({ openai: { chatGPTOnly: true, baseURL: 'https://other.invalid' } })).toThrow()
  expect(() => resolveProfiles({ openai: { chatGPTOnly: true, apiKeyEnv: 'ACME_KEY' } })).toThrow()
  const custom = resolveProfiles({ openai: { baseURL: 'https://other.invalid' } }).get('openai')
  expect(custom?.piProvider?.auth.oauth).toBeUndefined()
})

it('requires a new zero-price confirmation per Vultr turn, including ancillary fees', async () => {
  const id = 'deepseek-v4.1-flash-1214:free'
  const route = { id, requires_funding: false, pricing: { prompt: '0', completion: '0.00' }, supported_parameters: ['tools'] }
  const lookup = vi.fn()
  vi.stubGlobal('fetch', lookup)
  const check = () => verifyVultrPrice('https://api.vultrinference.com/v1', id, true, new AbortController().signal)
  lookup.mockResolvedValueOnce(Response.json({ data: [route] }))
  await check()
  for (const change of [{ id: 'other' }, { requires_funding: true }, { supported_parameters: [] },
    { pricing: { ...route.pricing, cache: '0.01' } }, { pricing: {} }]) {
    lookup.mockResolvedValueOnce(Response.json({ data: [{ ...route, ...change }] }))
    await expect(check()).rejects.toThrow('No prompt was sent')
  }
  expect(lookup).toHaveBeenCalledTimes(6)
})
