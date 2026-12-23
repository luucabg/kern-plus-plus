/** Synthetic OAuth grants are confined to the intercepted official catalog endpoint. */
import { afterEach, expect, it, vi } from 'vitest'
import type { OAuthCredential } from '@earendil-works/pi-ai'
import { createModels, getSupportedThinkingLevels } from '../src/models.ts'
import { resolveProfiles } from '../src/config.ts'
import { ChatGPTCatalog } from '../src/chatgpt-catalog.ts'

afterEach(() => { vi.unstubAllGlobals() })

function fixture() {
  const grant = (id: string): OAuthCredential => ({ type: 'oauth', clientId: id, scopes: ['chatgpt.tokens.use.direct'],
    access: 'synthetic-' + id, expires: Date.now() + 3_600_000, refresh: 'fixture-only' })
  let current: OAuthCredential | undefined = grant('first')
  const read = async () => current
  const models = createModels({ credentials: {
    read, list: async () => [], modify: async () => { throw Error('unexpected write') }, delete: async () => {},
  } })
  const provider = resolveProfiles({ openai: { chatGPTOnly: true } }).get('openai')?.piProvider
  if (!provider) throw Error('Missing built-in provider')
  models.setProvider(provider)
  const [a, b] = models.getModels('openai')
  if (!a || !b) throw Error('Need two Responses models')
  const row = { slug: b.id, visibility: 'list', display_name: 'Available', context_window: 123000,
    input_modalities: ['text'], default_reasoning_level: 'medium', supported_reasoning_levels: [{ effort: 'medium' }, { effort: 'high' }] }
  const lookup = vi.fn(async () => Response.json({ models: [row, { slug: a.id, visibility: 'hide' }] }))
  vi.stubGlobal('fetch', lookup)
  return { catalog: new ChatGPTCatalog(models, read), switchTo: (id?: string) => { current = id ? grant(id) : undefined }, lookup, row }
}

it('uses plan visibility, order and capabilities and invalidates on account change or logout', async () => {
  const { catalog, switchTo, lookup, row } = fixture()
  const [one, parallel] = await Promise.all([catalog.list(), catalog.list()])
  expect(one).toBe(parallel)
  expect(one?.models.map(m => m.id)).toEqual([row.slug])
  expect(one?.models[0]).toMatchObject({ name: 'Available', contextWindow: 123000, input: ['text'] })
  expect(getSupportedThinkingLevels(one!.models[0]!)).toEqual(['medium', 'high'])
  expect(one?.defaults.get(row.slug)).toBe('medium')
  expect(lookup).toHaveBeenCalledTimes(1)
  expect(lookup).toHaveBeenCalledWith('https://api.openai.com/v1/models', expect.objectContaining({ redirect: 'error' }))
  switchTo('second')
  expect((await catalog.list())?.identity).not.toBe(one?.identity)
  expect(lookup).toHaveBeenCalledTimes(2)
  switchTo()
  expect(await catalog.list()).toBeUndefined()
  expect(lookup).toHaveBeenCalledTimes(2)
})

it('blocks replay if a different account signs in between model selection and dispatch', async () => {
  const { catalog, switchTo } = fixture()
  const plan = await catalog.list()
  expect(plan).toBeDefined()
  await catalog.assertCurrent(plan!)
  switchTo('new-login')
  await expect(catalog.assertCurrent(plan!)).rejects.toThrow(/changed/u)
  switchTo()
  await expect(catalog.assertCurrent(plan!)).rejects.toThrow(/changed/u)
})

it('rejects custom headers on direct plan profiles and fails closed on a malformed catalog', async () => {
  expect(() => resolveProfiles({ openai: { chatGPTOnly: true, headers: { authorization: 'fixture' } } })).toThrow()
  const { catalog, lookup } = fixture()
  lookup.mockResolvedValueOnce(Response.json({ data: [{ id: 'api-model' }] }))
  await expect(catalog.list()).rejects.toThrow(/catalog/u)
  expect((await catalog.list())?.models).toHaveLength(1)
})
