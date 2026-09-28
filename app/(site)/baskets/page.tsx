import { redirect } from 'next/navigation'

/** The baskets have no index of their own: the family one is where most readers start. */
export default function Baskets() {
  redirect('/baskets/medium-family')
}
