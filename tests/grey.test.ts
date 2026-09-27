/**
 * The Grey protocol parser.
 *
 * Grey speaks OpenAI's shape but has no tool calling, so tools are carried
 * in the prompt and the reply is one JSON object. Everything above this
 * layer believes it is talking to a tool-calling provider, which only
 * holds if the parsing is exact — a missed tool call becomes a model
 * answering from memory, which is the one failure this platform cannot
 * have.
 */
import { describe, it, expect } from 'vitest'
import { parseProtocol, GREY_MODELS } from '../lib/ai/providers/grey'

describe('the Grey tool protocol', () => {
  it('reads a bare tool call', () => {
    const r = parseProtocol('{"tool": "get_price", "args": {"item_id": "bread"}}')
    expect(r.toolCalls).toHaveLength(1)
    expect(r.toolCalls[0].name).toBe('get_price')
    expect(r.toolCalls[0].args).toEqual({ item_id: 'bread' })
    expect(r.text).toBe('')
  })

  it('reads a tool call through a markdown fence', () => {
    const r = parseProtocol('```json\n{"tool": "list_suburbs", "args": {"city": "Harare"}}\n```')
    expect(r.toolCalls[0]?.name).toBe('list_suburbs')
  })

  it('reads a tool call a model wrapped in chatter', () => {
    const r = parseProtocol('Sure, let me look that up.\n{"tool": "get_price", "args": {"item_id": "milk"}}')
    expect(r.toolCalls[0]?.name).toBe('get_price')
  })

  it('reads a final answer', () => {
    const r = parseProtocol('{"answer": "A loaf costs about US$1.00."}')
    expect(r.toolCalls).toHaveLength(0)
    expect(r.text).toBe('A loaf costs about US$1.00.')
  })

  it('takes the tool call when a model sends a call and an answer together', () => {
    /* Seen in production: the reader was shown this string verbatim. */
    const r = parseProtocol('{"tool":"get_data_coverage","args":{}}{"answer":"I\u2019ll check what ZiMINDEX holds first."}')
    expect(r.toolCalls).toHaveLength(1)
    expect(r.toolCalls[0].name).toBe('get_data_coverage')
    expect(r.text).toBe('')
  })

  it('is not thrown by braces inside strings or quotes in the chatter', () => {
    const r = parseProtocol('Here\'s my "answer": {"answer": "Rates are {official} and {cash}."}')
    expect(r.text).toBe('Rates are {official} and {cash}.')
  })

  it('gives a tool call with no args an empty object rather than dropping it', () => {
    const r = parseProtocol('{"tool": "get_exchange_rates"}')
    expect(r.toolCalls[0]?.args).toEqual({})
  })

  it('never invents a tool call out of prose', () => {
    /* A model that ignores the protocol must not be read as calling
       something. Prose comes back as prose, and the numeral check above
       decides whether any figure in it is allowed. */
    const r = parseProtocol('Bread costs about a dollar in most shops.')
    expect(r.toolCalls).toHaveLength(0)
    expect(r.text).toContain('Bread costs')
  })

  it('survives malformed JSON without throwing', () => {
    const r = parseProtocol('{"tool": "get_price", "args": {broken')
    expect(r.toolCalls).toHaveLength(0)
    expect(r.text.length).toBeGreaterThan(0)
  })

  it('leads the rotation with the model that keeps to the protocol', () => {
    expect(GREY_MODELS[0]).toBe('gemini-3.8-flash')
    /* The list is the whole point: on any given day most of it is
       returning 502, and which part varies. */
    expect(GREY_MODELS.length).toBeGreaterThanOrEqual(15)
    expect(new Set(GREY_MODELS).size).toBe(GREY_MODELS.length)
  })
})
