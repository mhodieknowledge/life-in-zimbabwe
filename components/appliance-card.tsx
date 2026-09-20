'use client'

/**
 * One appliance: a tile you tick, and a dialog you adjust it in.
 *
 * The tile stays a tile. Every control an appliance needs used to sit
 * inline, so thirteen appliances meant thirteen sliders stacked down the
 * page whether or not you owned them — about fourteen hundred pixels of
 * knobs before the button. Now the grid shows what you have, and the
 * adjusting happens in a dialog over the top of it.
 *
 * The dialog offers two ways in, because they suit different appliances.
 *
 * A from-and-to is how somebody already knows their own house: the geyser
 * goes on at five and off at seven. For appliances that run in one stretch
 * that is the control, and it crosses midnight without complaint.
 *
 * Short-burst appliances get a total for the day instead. Nobody runs a
 * kettle from 6:00 to 6:15 and then stops, so asking for a from-and-to
 * would be asking them to invent a number to satisfy the form.
 *
 * Either way the suggestion cards come first, because one tap on "8pm–6am"
 * beats two dropdowns when the suggestion is right.
 *
 * Without JavaScript the dialog never opens; the tick still works and the
 * hours submit at their defaults, so the page still answers.
 */
import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui'
import {
  windowHours, fmtClock, describeUsage,
  type ClockWindow, type HourSuggestion,
} from '@/lib/calc/appliances'

const HOURS = Array.from({ length: 24 }, (_, i) => i)

/** Totals that read naturally for something used in spells. */
const SPELL_STEPS = [
  5 / 60, 10 / 60, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4,
]

export function ApplianceCard({
  id,
  label,
  icon,
  style,
  suggestions,
  defaultOn,
  defaultHours,
  defaultWindow,
}: {
  id: string
  label: string
  icon: string
  style: 'clock' | 'spells'
  suggestions: HourSuggestion[]
  defaultOn: boolean
  defaultHours: number
  defaultWindow: ClockWindow | null
}) {
  const [on, setOn] = useState(defaultOn)
  const [hours, setHours] = useState(defaultHours)
  const [win, setWin] = useState<ClockWindow | null>(defaultWindow)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)

  /* showModal() rather than the open attribute: it is what gives the
     dialog the top layer, the backdrop and Escape for free. */
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  function pickWindow(next: ClockWindow) {
    setWin(next)
    setHours(windowHours(next))
  }

  function pickSuggestion(s: HourSuggestion) {
    setHours(s.hours)
    /* A suggestion carries its own clock times where it has them, so the
       dialog reopens showing the same window the reader chose. */
    if (style === 'clock') setWin(s.window ?? null)
  }

  return (
    <div className={`liz-ap${on ? ' is-on' : ''}`}>
      <label className="liz-ap__tile">
        <input
          type="checkbox"
          name={`on_${id}`}
          value="1"
          checked={on}
          onChange={(e) => setOn(e.target.checked)}
          className="liz-ap__box"
        />
        <span className="liz-ap__art" aria-hidden>
          <Icon name={icon} size={26} />
        </span>
        <span className="liz-ap__name">{label}</span>
      </label>

      {on && (
        <button type="button" className="liz-ap__adjust" onClick={() => setOpen(true)}>
          <span className="liz-ap__when">{describeUsage(style, hours, win)}</span>
          <span className="liz-ap__adjust-cta">
            <Icon name="tune" size={14} />
            Adjust
          </span>
        </button>
      )}

      {/* The value the form actually submits. Kept out here rather than in
          the dialog so it travels whether or not the dialog was opened. */}
      <input type="hidden" name={`h_${id}`} value={hours} />
      {win && <input type="hidden" name={`w_${id}`} value={`${win.from}-${win.to}`} />}

      <dialog ref={ref} className="liz-dlg" onClose={() => setOpen(false)}>
        <div className="liz-dlg__head">
          <span className="liz-ap__art is-sm" aria-hidden><Icon name={icon} size={22} /></span>
          <div>
            <h2 className="liz-dlg__title">{label}</h2>
            <p className="liz-dlg__sub">{describeUsage(style, hours, win)}</p>
          </div>
          <button type="button" className="liz-dlg__x" onClick={() => setOpen(false)} aria-label="Close">
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="liz-dlg__body">
          <p className="liz-dlg__lbl">When is it on?</p>
          <div className="liz-dlg__cards">
            {suggestions.map((s) => {
              const sel = Math.abs(s.hours - hours) < 0.01
              return (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => pickSuggestion(s)}
                  className={`liz-dlg__card${sel ? ' is-sel' : ''}`}
                  aria-pressed={sel}
                >
                  <span className="liz-dlg__card-t">{s.label}</span>
                  <span className="liz-dlg__card-s">{fmtSpan(s.hours)}</span>
                </button>
              )
            })}
          </div>

          {style === 'clock' ? (
            <>
              <p className="liz-dlg__lbl">Or set the times</p>
              <div className="liz-dlg__times">
                <label>
                  <span>From</span>
                  <select
                    className="liz-usel"
                    value={win?.from ?? 0}
                    onChange={(e) => pickWindow({ from: Number(e.target.value), to: win?.to ?? 0 })}
                  >
                    {HOURS.map((h) => <option key={h} value={h}>{fmtClock(h)}</option>)}
                  </select>
                </label>
                <span className="liz-dlg__dash" aria-hidden>–</span>
                <label>
                  <span>To</span>
                  <select
                    className="liz-usel"
                    value={win?.to ?? 0}
                    onChange={(e) => pickWindow({ from: win?.from ?? 0, to: Number(e.target.value) })}
                  >
                    {HOURS.map((h) => <option key={h} value={h}>{fmtClock(h)}</option>)}
                  </select>
                </label>
              </div>
              <p className="liz-dlg__note">
                {hours >= 24
                  ? 'Same time both sides means all day and night.'
                  : `That is ${hours} ${hours === 1 ? 'hour' : 'hours'} a day.`}
              </p>
            </>
          ) : (
            <>
              <p className="liz-dlg__lbl">Or set the total for a day</p>
              <div className="liz-dlg__cards">
                {SPELL_STEPS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHours(h)}
                    className={`liz-dlg__card is-sm${Math.abs(h - hours) < 0.01 ? ' is-sel' : ''}`}
                    aria-pressed={Math.abs(h - hours) < 0.01}
                  >
                    <span className="liz-dlg__card-t">{fmtSpan(h)}</span>
                  </button>
                ))}
              </div>
              <p className="liz-dlg__note">
                Added up across the day, however many times you switch it on.
              </p>
            </>
          )}
        </div>

        <div className="liz-dlg__foot">
          <button type="button" className="liz-dlg__done" onClick={() => setOpen(false)}>Done</button>
        </div>
      </dialog>
    </div>
  )
}

/** "15 min", "2 h", "all day" — a span said the short way. */
function fmtSpan(h: number): string {
  if (h >= 24) return 'all day'
  if (h < 1) return `${Math.round(h * 60)} min`
  return `${h} h`
}
