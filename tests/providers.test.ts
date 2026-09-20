/**
 * Choosing a provider.
 *
 * The failure this guards against is silent: AI_PROVIDER_ORDER still
 * named "gemini" in production months after that provider was deleted,
 * so the list resolved to nothing and every question fell to the
 * deterministic engine in milliseconds. Nobody saw an error — the
 * assistant simply stopped thinking.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { availableProviders } from '../lib/ai/providers'

afterEach(() => {
  delete process.env.AI_PROVIDER_ORDER
  vi.restoreAllMocks()
})

describe('availableProviders', () => {
  it('returns the keyless default when nothing is configured', () => {
    const p = availableProviders()
    expect(p.length).toBeGreaterThan(0)
    expect(p[0].id).toBe('grey')
  })

  it('never returns an empty list for a stale name', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    process.env.AI_PROVIDER_ORDER = 'gemini,anthropic,openai'
    const p = availableProviders()
    expect(p.length).toBeGreaterThan(0)
    expect(p.some((x) => x.id === 'grey')).toBe(true)
  })

  it('says so when a configured name is not a provider', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    process.env.AI_PROVIDER_ORDER = 'gemini,grey'
    availableProviders()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('gemini'))
  })

  it('honours a real order', () => {
    process.env.AI_PROVIDER_ORDER = 'grey'
    expect(availableProviders().map((p) => p.id)).toEqual(['grey'])
  })

  it('treats a blank value as unset', () => {
    process.env.AI_PROVIDER_ORDER = ''
    expect(availableProviders()[0].id).toBe('grey')
  })
})
