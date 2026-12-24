/** Advisory-only mixed test results in foreground commands. */
import { expect, it } from 'vitest'
import { inspectTestReport } from '../src/test-report.ts'

const empty = { text: '', truncated: false }
const base = { exitCode: 0, signal: null, timedOut: false, stdout: empty, stderr: empty }

it.each([
  '# tests 3\r\n# fail 1\r\n# skipped 2',
  'ℹ tests 3\nℹ pass 1\nℹ fail 2',
  'Ran 1 test in 0.015s\n\nFAILED (failures=1)',
  'Ran 2 tests in 0.088s\n\nFAILED (errors=1, skipped=1)',
  'test result: FAILED. 2 passed; 1 failed; 0 ignored; 0 measured',
  '=== short test summary info ===\nERROR test.py::test_a\n1 error in 1.22s',
])('flags failure evidence on either stream without changing status for %s', (text) => {
  const full = { text, truncated: false }
  const input = { ...base, stdout: full }
  const result = inspectTestReport(input)
  expect(result).toEqual({ notice: '[Kern++: Test failures reported despite shell exit 0. Check each test run separately. A later command can mask an earlier failure.]' })
  expect(inspectTestReport({ ...base, stderr: full })).toEqual(result)
  expect(inspectTestReport({ ...input, aborted: true })).toEqual({})
  expect(inspectTestReport({ ...input, exitCode: 1 })).toEqual({})
  expect(input.stdout.text).toBe(text)
})

it.each([
  'ERROR: build failed\nFAILED test.py::test_example',
  '# fail 1', '# tests 0\n# fail 0', 'ℹ tests 7\nℹ fail 0',
  'FAILED (errors=10)', 'Ran 1 test in 1.2s\n\nOK',
  '=== short test summary info ===\nXFAIL test.py::test_a',
  'test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured',
])('does not infer failure from unrelated or passing logs for %s', (text) => {
  expect(inspectTestReport({ ...base, stdout: { text, truncated: false } })).toEqual({})
})

it.each([
  'E   assert 3 == 2\r\n=== short test summary info ===\r\nFAILED test.py::test_pair - assert 3 == 2\r\n',
  'E       AssertionError: extra entry\n=== short test summary info ===\nFAILED test.py::test_pair',
  'FAIL: test_items (tests.Items)\nAssertionError: 3 != 2\nRan 3 tests in 0.003s\nFAILED (failures=1)',
  "  code: 'ERR_ASSERTION'\n# tests 3\n# fail 1",
  "  code: 'ERR_ASSERTION',\nℹ tests 3\nℹ fail 1",
  'assertion `left == right` failed\n\ntest result: FAILED. 2 passed; 1 failed; 0 ignored',
])('asks for independent evidence before revising a failing assertion for %s', (text) => {
  const full = { text, truncated: false }
  const input = { ...base, exitCode: 1, stderr: full }
  const notice = inspectTestReport(input).notice
  expect(notice).toContain('Before changing an assertion')
  expect(notice).toContain('independent')
  expect(inspectTestReport({ ...input, stdout: full }).notice).toBe(notice)
  expect(inspectTestReport({ ...input, exitCode: 0 }).notice).toContain('shell exit 0')
  expect(inspectTestReport({ ...input, timedOut: true })).toEqual({})
  expect(inspectTestReport({ ...input, stderr: { ...full, truncated: true } })).toEqual({})
  expect(input.stderr.text).toBe(text)
})

it.each([
  'E   assert 3 == 2\n=== short test summary info ===\nERROR test.py::test_setup',
  '=== short test summary info ===\nFAILED test.py::test_pair - ValueError: missing',
  'E   AssertionError: unrelated\n# tests 1\n# fail 1',
  "  code: 'ERR_ASSERTION'\n# tests 1\n# fail 0",
  'AssertionError: old log\nRan 3 tests in 0.001s\nFAILED (errors=1)',
  'assertion failed\nTest suite did not run',
])('leaves other failures and partial signatures alone for %s', (text) => {
  expect(inspectTestReport({ ...base, exitCode: 1, stdout: { text, truncated: false } })).toEqual({})
})
