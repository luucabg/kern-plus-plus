import { describe, expect, it } from 'vitest'
import { parseAddressBar } from '../src/client/browser/addressBar.ts'

const app = 'https://app.example'

describe('Human browser submissions', () => {
  it('encodes technical questions as one query, including long and non-ASCII text', () => {
    for (const text of ['ss', 'C++', 'C#', 'std::vector', '¿Cómo usar React 19.2 y C++?', 'node.js docs',
      '2026', '.NET 10 docs', 'What is 2 + 2?', 'site:developer.mozilla.org fetch', 'how to use npm & pnpm #1',
      'How do I handle a rejected promise when a React component has already unmounted?']) {
      const result = parseAddressBar(' ' + text + ' ', 'Google', app)
      expect(result.ok && result.target.url).toBe('https://www.google.com/search?q=' + encodeURIComponent(text))
    }
    const result = parseAddressBar('C++', 'DuckDuckGo', app)
    expect(result.ok && result.target.url).toBe('https://duckduckgo.com/?q=C%2B%2B')
  })

  it('keeps explicit addresses, development servers and internal hosts out of search', () => {
    for (const [value, url] of [
      ['example.org', 'https://example.org/'],
      ['example.org:8443/path?q=foo#test', 'https://example.org:8443/path?q=foo#test'],
      ['https://localhost:5000', 'https://localhost:5000/'],
      ['localhost:3000/example', 'http://localhost:3000/example'],
      ['127.0.0.1:5173', 'http://127.0.0.1:5173/'],
      ['[::1]:8000', 'http://[::1]:8000/'],
      ['intranet:7443/docs', 'https://intranet:7443/docs'],
      ['https://docs.example/a b', 'https://docs.example/a%20b'],
      ['例え.テスト', 'https://xn--r8jz45g.xn--zckzah/'],
    ] as const) {
      const result = parseAddressBar(value, 'Google', app)
      expect(result.ok && result.target.url).toBe(url)
    }
  })

  it('refuses private-looking input and invalid addresses instead of leaking them to search or DNS', () => {
    for (const value of ['', 'javascript:alert(1)', 'data:text/html,test', 'ftp://test.example', 'file:///path',
      'https://user:pass@host.example', 'me@example.org', 'C:\\Projects\\sample\\file.txt', '\\\\host\\share',
      '/home/user/doc', '~/notes', '../source', '.env', 'sk-' + 'x'.repeat(28), 'Bearer abcdef',
      'API_KEY=example', 'authorization: demo', 'aa'.repeat(13), 'find .env.local', 'docs?token=sample',
      'ghp_' + 'z'.repeat(24), 'localhost:999999', 'a'.repeat(17_000)]) {
      expect(parseAddressBar(value, 'Google', app).ok, value.slice(0, 40)).toBe(false)
    }
    expect(parseAddressBar(app, 'Google', app)).toEqual({ ok: false, reason: 'application-origin' })
  })
})
