/**
 * Form controls.
 *
 * Every control here is a real HTML control inside a plain form. The builder
 * is a multi-step GET form, so a step submit is a navigation and the answers
 * live in the URL — shareable, bookmarkable, and working with JavaScript off.
 *
 * Labels carry the question; nothing here explains itself in a paragraph.
 * Where a number needs context ("a family home uses 300–500"), it is a short
 * hint under the control, not prose beside it.
 */
import type { ReactNode } from 'react'
import Link from '@/components/ui/Link'
import { Icon } from '@/components/ui/Icon'
import { Button } from '@/components/ui'

/* ------------------------------------------------------------------ */
/* Field wrapper                                                       */
/* ------------------------------------------------------------------ */

export function Field({
  label,
  hint,
  htmlFor,
  children,
  span,
  group,
}: {
  label: string
  hint?: string
  htmlFor?: string
  children: ReactNode
  span?: boolean
  /**
   * True when the control is a radio group. A `<label>` may only wrap one
   * form control, so a group gets a heading instead — its radios are each
   * wrapped in their own label already.
   */
  group?: boolean
}) {
  const style = { minWidth: 0, gridColumn: span ? '1 / -1' : undefined }

  const caption = (
    <span className="t-label" style={{ display: 'block', marginBottom: 7, color: 'var(--text-2)' }}>
      {label}
    </span>
  )
  const note = hint ? (
    <span className="t-xs" style={{ display: 'block', color: 'var(--text-3)', marginTop: 6 }}>
      {hint}
    </span>
  ) : null

  if (group) {
    return (
      <fieldset style={{ ...style, border: 0, margin: 0, padding: 0 }}>
        <legend className="t-label" style={{ padding: 0, marginBottom: 7, color: 'var(--text-2)' }}>
          {label}
        </legend>
        {children}
        {note}
      </fieldset>
    )
  }

  // Wrapping associates the label with the control without needing an id.
  return (
    <label htmlFor={htmlFor} style={{ display: 'block', ...style }}>
      {caption}
      {children}
      {note}
    </label>
  )
}

/** Fields laid out on a two-column grid that collapses at phone width. */
export function FieldGrid({ children }: { children: ReactNode }) {
  return <div className="liz-fieldgrid">{children}</div>
}

/* ------------------------------------------------------------------ */
/* Text & number input                                                 */
/* ------------------------------------------------------------------ */

export function TextInput({
  name,
  defaultValue,
  placeholder,
  type = 'text',
  min,
  max,
  step,
  id,
  prefix,
  suffix,
  inputMode,
  required,
  maxLength,
}: {
  name: string
  defaultValue?: string | number
  placeholder?: string
  type?: 'text' | 'number' | 'email' | 'password' | 'search' | 'url' | 'date'
  min?: number | string
  max?: number | string
  step?: number | 'any'
  id?: string
  prefix?: string
  suffix?: string
  inputMode?: 'numeric' | 'decimal' | 'text'
  required?: boolean
  /** For free-text fields the engine truncates anyway, so the browser
      stops the reader before the server has to. */
  maxLength?: number
}) {
  const input = (
    <input
      id={id}
      className="liz-input"
      type={type}
      name={name}
      defaultValue={defaultValue}
      placeholder={placeholder}
      min={min}
      max={max}
      step={step}
      inputMode={inputMode ?? (type === 'number' ? 'decimal' : undefined)}
      required={required}
      maxLength={maxLength}
    />
  )
  if (!prefix && !suffix) return input
  return (
    <div className="liz-input-wrap">
      {prefix && <span className="liz-input-affix">{prefix}</span>}
      {input}
      {suffix && <span className="liz-input-affix liz-input-affix--end">{suffix}</span>}
    </div>
  )
}

export function Textarea({
  name,
  defaultValue,
  placeholder,
  rows = 3,
  maxLength,
  id,
}: {
  name: string
  defaultValue?: string
  placeholder?: string
  rows?: number
  maxLength?: number
  id?: string
}) {
  return (
    <textarea
      id={id}
      className="liz-input"
      name={name}
      defaultValue={defaultValue}
      placeholder={placeholder}
      rows={rows}
      maxLength={maxLength}
    />
  )
}

export function Select({
  name,
  defaultValue,
  options,
  id,
}: {
  name: string
  defaultValue?: string
  options: { value: string; label: string }[]
  id?: string
}) {
  return (
    <select id={id} className="liz-input" name={name} defaultValue={defaultValue}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

/* ------------------------------------------------------------------ */
/* Choice controls                                                     */
/* ------------------------------------------------------------------ */

/**
 * Radio group rendered as a segmented control.
 *
 * Real radios under the skin, so it keeps keyboard navigation and submits
 * with the form. Three or fewer options sit on one row; more wrap.
 */
export function SegmentedField({
  name,
  value,
  options,
}: {
  name: string
  value: string
  options: { value: string; label: string; icon?: string }[]
}) {
  return (
    <div className="liz-segmented" role="radiogroup">
      {options.map((o) => (
        <label key={o.value} className="liz-segmented__opt">
          <input type="radio" name={name} value={o.value} defaultChecked={o.value === value} />
          <span>
            {o.icon && <Icon name={o.icon} size={16} />}
            {o.label}
          </span>
        </label>
      ))}
    </div>
  )
}

/** Larger radio cards, for a choice that carries a second line. */
export function ChoiceCards({
  name,
  value,
  options,
  columns = 2,
}: {
  name: string
  value: string
  options: { value: string; label: string; sub?: string; icon?: string }[]
  columns?: number
}) {
  return (
    <div className="liz-choices" style={{ ['--cols' as string]: String(columns) }}>
      {options.map((o) => (
        <label key={o.value} className="liz-choice">
          <input type="radio" name={name} value={o.value} defaultChecked={o.value === value} />
          <span className="liz-choice__body">
            {o.icon && <Icon name={o.icon} size={20} className="liz-choice__icon" />}
            <span className="liz-choice__label">{o.label}</span>
            {o.sub && <span className="liz-choice__sub">{o.sub}</span>}
          </span>
          <span className="liz-choice__mark" aria-hidden="true" />
        </label>
      ))}
    </div>
  )
}

/**
 * Multi-select cards.
 *
 * Ticking nothing must be distinguishable from never having been asked, or
 * a household that genuinely owns no listed appliance would silently fall
 * back to the defaults. The empty hidden input makes "none of these" a
 * value the form actually submits.
 */
export function CheckCards({
  name,
  values,
  options,
  columns = 2,
}: {
  name: string
  values: string[]
  options: { value: string; label: string; sub?: string; icon?: string }[]
  columns?: number
}) {
  const on = new Set(values)
  return (
    <>
      <input type="hidden" name={name} value="" />
      <div className="liz-choices" style={{ ['--cols' as string]: String(columns) }}>
        {options.map((o) => (
          <label key={o.value} className="liz-choice">
            <input type="checkbox" name={name} value={o.value} defaultChecked={on.has(o.value)} />
            <span className="liz-choice__body">
              {o.icon && <Icon name={o.icon} size={20} className="liz-choice__icon" />}
              <span className="liz-choice__label">{o.label}</span>
              {o.sub && <span className="liz-choice__sub">{o.sub}</span>}
            </span>
            <span className="liz-choice__mark" aria-hidden="true" />
          </label>
        ))}
      </div>
    </>
  )
}

/** A yes/no switch. Hidden companion input keeps "no" a submitted value. */
export function ToggleField({
  name,
  label,
  defaultChecked,
  sub,
}: {
  name: string
  label: string
  defaultChecked?: boolean
  sub?: string
}) {
  return (
    <label className="liz-toggle">
      <span style={{ minWidth: 0 }}>
        <span className="t-body" style={{ fontWeight: 600, display: 'block' }}>{label}</span>
        {sub && <span className="t-xs" style={{ color: 'var(--text-3)' }}>{sub}</span>}
      </span>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} />
      <span className="liz-toggle__track" aria-hidden="true">
        <span className="liz-toggle__thumb" />
      </span>
    </label>
  )
}

/* ------------------------------------------------------------------ */
/* Step scaffolding                                                    */
/* ------------------------------------------------------------------ */

export function StepIndicator({
  steps,
  current,
  hrefFor,
}: {
  steps: { id: number; label: string }[]
  current: number
  hrefFor?: (id: number) => string | undefined
}) {
  return (
    <ol className="liz-steps" aria-label="Progress">
      {steps.map((s) => {
        const done = s.id < current
        const on = s.id === current
        const href = done && hrefFor ? hrefFor(s.id) : undefined
        const body = (
          <>
            <span className="liz-steps__dot">
              {done ? <Icon name="check_circle" size={15} fill /> : s.id}
            </span>
            <span className="liz-steps__label">{s.label}</span>
          </>
        )
        return (
          <li key={s.id} className="liz-steps__item" data-state={on ? 'current' : done ? 'done' : 'todo'}>
            {href ? <Link href={href} className="liz-steps__link">{body}</Link> : body}
          </li>
        )
      })}
    </ol>
  )
}

/** The bar that carries Back / Continue. Sticks to the bottom on mobile. */
export function StepActions({
  backHref,
  submitLabel,
  note,
}: {
  backHref?: string
  submitLabel: string
  note?: string
}) {
  return (
    <div className="liz-stepbar">
      {backHref ? (
        <Button href={backHref} variant="text" icon="arrow_back">Back</Button>
      ) : (
        <span />
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        {note && <span className="t-xs liz-stepbar__note">{note}</span>}
        <Button type="submit" variant="filled" trailingIcon="arrow_forward">{submitLabel}</Button>
      </div>
    </div>
  )
}

/** Carries answers from earlier steps through the next submit. */
export function CarryForward({ values }: { values: Record<string, string | number | undefined> }) {
  return (
    <>
      {Object.entries(values).map(([k, v]) =>
        v === undefined || v === '' ? null : <input key={k} type="hidden" name={k} value={String(v)} />,
      )}
    </>
  )
}
