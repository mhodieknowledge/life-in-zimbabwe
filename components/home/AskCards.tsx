import Link from 'next/link'
import { Icon } from '@/components/ui'

/**
 * Questions worth asking, as cards that ask them.
 *
 * A search box is a blank page with a cursor in it, and a blank page is
 * the hardest thing to answer. These are the questions people actually
 * arrive with, each one a link that opens the thread with the question
 * already put — so the first thing a reader sees the assistant do is
 * answer something, rather than wait.
 *
 * Every one of them is a question we can answer from what we hold: a
 * shelf price, the published tariff, a rate we collected. Putting
 * "what is rent in Harare?" here would be advertising a refusal.
 */
const QUESTIONS = [
  { q: 'What does a loaf of bread cost?', icon: 'grocery' },
  { q: 'How much is 300 units of electricity?', icon: 'bolt' },
  { q: 'What is the cash rate today?', icon: 'currency_exchange' },
  { q: 'What does a family of four spend on food?', icon: 'shopping_basket' },
  { q: 'How much is a litre of diesel?', icon: 'local_gas_station' },
  { q: 'What is 500 rand worth in US dollars?', icon: 'swap_horiz' },
]

export function AskCards() {
  return (
    <section className="liz-faq" id="questions">
      <h2 className="liz-faq__title">Questions people ask</h2>

      <ul className="liz-faq__list">
        {QUESTIONS.map(({ q, icon }) => (
          <li key={q}>
            <Link href={`/ask?q=${encodeURIComponent(q)}`} className="liz-faq__card">
              <span className="liz-faq__icon" aria-hidden>
                <Icon name={icon} size={18} />
              </span>
              <span className="liz-faq__q">{q}</span>
              <Icon name="arrow_outward" size={16} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
