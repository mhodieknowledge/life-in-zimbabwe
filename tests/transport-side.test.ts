/**
 * Which side of the transport page a price belongs on.
 *
 * The classifier decides whether a figure is shown to somebody who drives
 * or to somebody who catches a kombi, and getting it wrong is not a layout
 * bug — ZINARA's bus toll was landing under public transport, where
 * "Buses US$8.00" reads as the price of a bus ticket. It is eight dollars
 * a bus operator pays at a tollgate.
 */
import { describe, it, expect } from 'vitest'
import { transportSideFor } from '../lib/taxonomy'

describe('a toll is always the driver’s side', () => {
  for (const n of [
    'Toll, bus — premium roads',
    'Toll, minibus — other roads',
    'Toll, light motor-vehicle — premium roads',
    'Toll, haulage truck — other roads',
  ]) {
    it(`${n}`, () => expect(transportSideFor(n)).toBe('car'))
  }
})

describe('a fare is the passenger’s side', () => {
  for (const n of ['Kombi fare, town to Mbare', 'Bus fare Harare to Bulawayo', 'inDrive trip', 'Taxi fare']) {
    it(`${n}`, () => expect(transportSideFor(n)).toBe('no-car'))
  }
})

describe('running a vehicle is the driver’s side', () => {
  for (const n of ['Diesel', 'Blend Petrol', 'Vehicle licence fee', 'Certificate of fitness inspection']) {
    it(`${n}`, () => expect(transportSideFor(n)).toBe('car'))
  }
})
