/**
 * Reading numbers out of the environment.
 *
 * The case that matters is the blank one. A hosting dashboard produces an
 * empty string whenever someone adds a key and leaves the value box alone,
 * `??` does not catch it, and Number('') is 0 — which set the assistant's
 * daily ceiling to zero in production and refused every request with a
 * message about capacity, on a counter that had never counted anything.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { envInt, envPositiveInt } from '../lib/env'

const KEY = 'TEST_ENV_NUMBER'
afterEach(() => {
  delete process.env[KEY]
  vi.restoreAllMocks()
})

describe('envInt', () => {
  it('falls back when the variable is absent', () => {
    expect(envInt(KEY, 2000)).toBe(2000)
  })

  it('falls back when the variable is present but blank', () => {
    process.env[KEY] = ''
    expect(envInt(KEY, 2000)).toBe(2000)
  })

  it('falls back when the variable is only whitespace', () => {
    process.env[KEY] = '   '
    expect(envInt(KEY, 2000)).toBe(2000)
  })

  it('falls back, loudly, when the variable is not a number', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    process.env[KEY] = 'lots'
    expect(envInt(KEY, 2000)).toBe(2000)
    expect(warn).toHaveBeenCalled()
  })

  it('reads a real value, spaces and all', () => {
    process.env[KEY] = ' 50 '
    expect(envInt(KEY, 2000)).toBe(50)
  })

  it('allows a deliberate zero', () => {
    process.env[KEY] = '0'
    expect(envInt(KEY, 7)).toBe(0)
  })
})

describe('envPositiveInt', () => {
  it('refuses a zero that would switch the limit off', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    process.env[KEY] = '0'
    expect(envPositiveInt(KEY, 2000)).toBe(2000)
    expect(warn).toHaveBeenCalled()
  })

  it('refuses a negative limit', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    process.env[KEY] = '-5'
    expect(envPositiveInt(KEY, 2000)).toBe(2000)
  })

  it('keeps a genuine limit', () => {
    process.env[KEY] = '40'
    expect(envPositiveInt(KEY, 2000)).toBe(40)
  })
})

describe('the rate limiter survives a blank ceiling', () => {
  /* The regression itself. The ceiling is a default parameter, so it is
     read on every call, and setting the variable here reproduces exactly
     what production had: the key present, the value empty. */
  it('allows a first request when AI_DAILY_CEILING is empty', async () => {
    const { rateLimit } = await import('../lib/ratelimit')
    process.env.AI_DAILY_CEILING = ''
    try {
      expect(rateLimit(`blank-${Math.random()}`, 40).allowed).toBe(true)
    } finally {
      delete process.env.AI_DAILY_CEILING
    }
  })

  /* The guard must still guard. The global bucket is module state shared
     by every test in this file, so this asserts the per-caller limit under
     a ceiling high enough not to interfere. */
  it('still refuses a caller who has used their allowance', async () => {
    const { rateLimit } = await import('../lib/ratelimit')
    const key = `full-${Math.random()}`
    expect(rateLimit(key, 2, 3_600_000, 1_000_000).allowed).toBe(true)
    expect(rateLimit(key, 2, 3_600_000, 1_000_000).allowed).toBe(true)
    const third = rateLimit(key, 2, 3_600_000, 1_000_000)
    expect(third.allowed).toBe(false)
    expect(third.reason).toBe('too many requests')
  })
})
