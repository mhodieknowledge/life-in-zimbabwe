'use client'

import { useState } from 'react'

/**
 * A number chosen by dragging, with the number showing.
 *
 * The household size used to be four cards — "just me", "me and my
 * partner", "with children", "something else" — which is a guess at
 * four households in a country of many, and a reader whose house holds
 * six had to pick the nearest wrong one. A number is a number.
 *
 * The readout is rendered on the server at its starting value, so
 * without JavaScript the slider still submits and still shows where it
 * began; all that is lost is the figure moving under the thumb.
 */
export function Slider({
  name,
  label,
  min = 0,
  max = 12,
  defaultValue,
  unit,
  units,
}: {
  name: string
  label: string
  min?: number
  max?: number
  defaultValue: number
  /** What one of them is called. */
  unit: string
  /** And what two of them are called, since English rarely just adds s. */
  units: string
}) {
  const [value, setValue] = useState(defaultValue)

  return (
    <div className="liz-slider">
      <div className="liz-slider__head">
        <span className="liz-slider__label">{label}</span>
        <span className="liz-slider__value num">
          {value} <span>{value === 1 ? unit : units}</span>
        </span>
      </div>

      <input
        type="range"
        className="liz-slider__range"
        name={name}
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => setValue(Number(e.target.value))}
        aria-label={label}
      />

      <div className="liz-slider__scale" aria-hidden>
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  )
}
