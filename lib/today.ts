/**
 * Today's date where the data lives: Harare.
 *
 * Every date the collectors store is a Zimbabwean one — a source page
 * published after midnight in Harare is dated the new day. The app used
 * to compare those against the UTC date, which is two hours behind, so
 * from 22:00 to midnight UTC each night a tariff, a cash rate or a pump
 * price collected that evening was "in the future" and ignored: the
 * electricity calculator said no tariff was held and a conversion at the
 * cash rate failed. Zimbabwe keeps no daylight saving, so this is exact.
 */
const HARARE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Harare',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function todayISO(now: Date = new Date()): string {
  return HARARE.format(now)
}
