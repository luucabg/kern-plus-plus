// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { operateDocument, waitForControl, type PageCommand } from '../src/browser-document.ts'

function run(command: PageCommand, step: 'review' | 'perform' = 'perform') {
  return operateDocument({ origin: location.origin, token: 'abcdef00', command, step })
}

beforeEach(() => {
  // JSDOM has no layout or hit testing. Keep native fields, labels, events and code paths.
  const rect = () => new DOMRect(10, 10, 160, 25)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(rect)
  Object.defineProperty(Element.prototype, 'checkVisibility', { configurable: true, value: () => true })
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: rect })
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => document.querySelector('textarea,input,button') })
})

afterEach(() => {
  document.body.replaceChildren()
  Reflect.deleteProperty(Element.prototype, 'checkVisibility')
  Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
  Reflect.deleteProperty(document, 'elementFromPoint')
  Reflect.deleteProperty(globalThis, 'kernElements')
  vi.restoreAllMocks()
})

const target = 'abcdef00-1'
const fill = { action: 'fill', target, text: 'Ready for review.\nTwo checks passed.' } as const

it('reviews an empty textarea, dispatches plain text once and never submits or reads the draft back', () => {
  document.body.innerHTML = '<form><textarea placeholder="Work notes"></textarea></form>'
  const field = document.querySelector('textarea')!
  const changed = vi.fn(), submitted = vi.fn()
  field.addEventListener('input', changed)
  document.querySelector('form')!.addEventListener('submit', submitted)
  expect(run({ action: 'inspect' }).text).toContain(target + ' empty field')
  expect(run(fill, 'review').label).toBe('Work notes')
  expect(field.value).toBe('')
  expect(changed).not.toHaveBeenCalled()
  expect(run(fill).text).toBe('Text entered.')
  expect(field.value).toBe(fill.text)
  expect(changed).toHaveBeenCalledOnce()
  expect(submitted).not.toHaveBeenCalled()
  expect(run(fill).refused).toBe(true)
  const next = run({ action: 'inspect' }).text
  expect(next).not.toContain('Ready for review')
  expect(next).not.toContain(target)
})

it('rejects private or changed targets, lengths the control cannot hold and line breaks in single-line fields', () => {
  document.body.innerHTML = '<form><textarea placeholder="Work notes"></textarea></form>'
  const field = document.querySelector('textarea')!
  expect(run({ action: 'inspect' }).text).toContain(target)
  expect(run(fill, 'review').label).toBe('Work notes')
  field.value = 'Draft from the owner'
  expect(run(fill).refused).toBe(true)
  expect(field.value).toBe('Draft from the owner')
  field.value = ''
  field.maxLength = 8
  run({ action: 'inspect' })
  expect(run(fill, 'review').refused).toBe(true)
  field.name = 'access_token'
  expect(run({ action: 'inspect' }).text).not.toContain(target)
  field.name = 'memo'
  field.form!.setAttribute('data-private', '')
  expect(run({ action: 'inspect' }).text).not.toContain(target)
  document.body.innerHTML = '<input placeholder="Title">'
  expect(run({ action: 'inspect' }).text).toContain(target)
  expect(run(fill, 'review').refused).toBe(true)
})

it('observes a pending control only until it is enabled or replaced, without a second click', async () => {
  document.body.innerHTML = '<button aria-label="Save">Save</button>'
  const button = document.querySelector('button')!
  const clicked = vi.fn(() => { button.disabled = true })
  button.addEventListener('click', clicked)
  run({ action: 'inspect' })
  expect(run({ action: 'click', target }).pending).toBe(true)
  const ready = waitForControl()
  expect(ready).toBeInstanceOf(Promise)
  button.replaceWith(document.createElement('p'))
  await expect(ready).resolves.toBe(true)
  expect(waitForControl()).toBe(true)
  expect(clicked).toHaveBeenCalledOnce()
})

it('bounds the wait for a busy form with a distinct incomplete result', async () => {
  vi.useFakeTimers()
  try {
    document.body.innerHTML = '<div><button aria-label="Save">Save</button></div>'
    const button = document.querySelector('button')!
    button.addEventListener('click', () => { button.parentElement!.setAttribute('aria-busy', 'true') })
    run({ action: 'inspect' })
    expect(run({ action: 'click', target }).pending).toBe(true)
    const ready = waitForControl()
    vi.advanceTimersByTime(2000)
    await expect(ready).resolves.toBe(false)
    expect(waitForControl()).toBe(true)
  } finally { vi.useRealTimers() }
})

it('keeps ordinary verification instructions readable while blocking challenges and sensitive fields', () => {
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => document.body.firstElementChild })
  const read = (html: string) => {
    document.body.innerHTML = html
    return run({ action: 'inspect' }).text
  }
  expect(read('<div>Verify the installation before continuing.</div>')).toContain('Verify the installation before continuing.')
  expect(read('<input placeholder="Verify the installation">')).not.toContain(target)
  for (const html of ['<p>Verify the login code 123456</p>', '<p>Verify 521472</p>', '<p>Verify your identity</p>',
    '<p>Verification string AAABBB</p>', '<form>Verify sample identity</form>', '<p data-private>Verify private text</p>']) {
    expect(read(html)).toContain('"visibleText":""')
  }
})
