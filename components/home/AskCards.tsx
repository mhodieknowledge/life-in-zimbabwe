import Link from '@/components/ui/Link'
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
  'What does a loaf of bread cost?',
  'How much is 300 units of electricity?',
  'What is the cash rate today?',
  'What does a family of four spend on food?',
  'How much is a litre of diesel?',
  'What is 500 rand worth in US dollars?',
]

export function AskCards() {
  return (
    <section className="liz-faq" id="questions">
      <h2 className="liz-faq__title">Questions people ask</h2>

      <ul className="liz-faq__list">
        {QUESTIONS.map((q) => (
          <li key={q}>
            <Link href={`/ask?q=${encodeURIComponent(q)}`} className="liz-faq__card">
              <span className="liz-faq__q">{q}</span>
              <Icon name="arrow_outward" size={16} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
