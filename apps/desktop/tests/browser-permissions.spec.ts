import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { BrowserPermissions } from '../src/browser-permissions.ts'

const homes: string[] = []
async function setup() {
  const home = await mkdtemp(join(tmpdir(), 'kern-browser-access-'))
  homes.push(home)
  return { home, prefs: await BrowserPermissions.open(home) }
}
afterEach(async () => {
  for (const home of homes.splice(0)) await rm(home, { recursive: true, force: true })
})

it('persists only rules for exact origins, not active conversations or one-time decisions', async () => {
  const { home, prefs } = await setup()
  expect(prefs.current).toEqual({ access: 'session', mode: 'navigate', sites: [] })
  const policy = { access: 'ask', mode: 'observe', sites: [
    { origin: 'https://docs.example', access: 'allow' }, { origin: 'http://localhost:3000', access: 'block' },
  ] }
  await prefs.save(policy)
  expect((await BrowserPermissions.open(home)).current).toEqual(policy)
  for (const origin of ['http://public.example', 'https://docs.example/path', 'https://docs.example?token=sample',
    'https://example.com@docs.example', 'file:///a', 'https://*.example.com', 'https://login.microsoftonline.com']) {
    await expect(prefs.save({ ...policy, sites: [{ origin, access: 'allow' }] })).rejects.toThrow()
  }
  await expect(prefs.save({ ...policy, sites: [...policy.sites, ...policy.sites] })).rejects.toThrow()
  await expect(prefs.save({ ...policy, consent: true })).rejects.toThrow()
  expect(JSON.parse(await readFile(join(home, 'browser-permissions.json'), 'utf8'))).toEqual(policy)
})

it('fails closed on broken preferences and can be restored by saving a valid policy', async () => {
  const { home } = await setup()
  await writeFile(join(home, 'browser-permissions.json'), '{"access":"allow","sites":false}')
  const prefs = await BrowserPermissions.open(home)
  expect(prefs.current.access).toBe('block')
  expect(prefs.unavailable).toBe(true)
  await prefs.save({ access: 'session', mode: 'observe', sites: [] })
  expect(prefs.unavailable).toBe(false)
})
