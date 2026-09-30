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
import { availableProviders, openAIExtraBody } from '../lib/ai/providers'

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

describe('openAIExtraBody', () => {
  it('turns thinking off for z.ai, which otherwise stalls past the timeout', () => {
    expect(openAIExtraBody('https://api.z.ai/api/paas/v4', '')).toEqual({ thinking: { type: 'disabled' } })
  })

  it('adds nothing for other providers', () => {
    expect(openAIExtraBody('https://api.openai.com/v1', undefined)).toEqual({})
    expect(openAIExtraBody('https://notz.ai.example.com/v1', undefined)).toEqual({})
  })

  it('uses OPENAI_EXTRA_BODY when it is set, for any provider', () => {
    expect(openAIExtraBody('https://api.z.ai/api/paas/v4', '{"thinking":{"type":"enabled"}}')).toEqual({ thinking: { type: 'enabled' } })
    expect(openAIExtraBody('https://openrouter.ai/api/v1', '{"provider":{"sort":"latency"}}')).toEqual({ provider: { sort: 'latency' } })
  })

  it('ignores, and reports, a value that is not a JSON object', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(openAIExtraBody('https://api.z.ai/api/paas/v4', 'thinking=off')).toEqual({})
    expect(openAIExtraBody('https://api.z.ai/api/paas/v4', '[1,2]')).toEqual({})
    expect(warn).toHaveBeenCalledTimes(2)
  })
})
