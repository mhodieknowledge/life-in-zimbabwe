/**
 * Icon set — inline SVG, no web font.
 *
 * An icon font is a blocking remote dependency that renders its ligature
 * text while loading, which on a slow connection means the interface shows
 * the word "shopping_basket" where an icon should be. These are geometric
 * stroke icons drawn from primitives: consistent 24px grid, 2px stroke,
 * round caps and joins, and they inherit currentColor.
 */
import type { CSSProperties } from 'react'

type P = { className?: string }

/** Path/primitive geometry for each icon on a 24×24 grid. */
const ICONS: Record<string, (p: P) => React.ReactNode> = {
  /* ---- navigation ---- */
  menu: () => <><line x1="3" y1="7" x2="21" y2="7" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="17" x2="21" y2="17" /></>,
  close: () => <><line x1="5" y1="5" x2="19" y2="19" /><line x1="19" y1="5" x2="5" y2="19" /></>,
  home: () => <><path d="M4 10.5 12 4l8 6.5" /><path d="M6 10v9h12v-9" /></>,
  chevron_right: () => <polyline points="9 5 16 12 9 19" />,
  chevron_left: () => <polyline points="15 5 8 12 15 19" />,
  expand_more: () => <polyline points="5 9 12 16 19 9" />,
  arrow_forward: () => <><line x1="4" y1="12" x2="19" y2="12" /><polyline points="13 6 19 12 13 18" /></>,
  arrow_back: () => <><line x1="20" y1="12" x2="5" y2="12" /><polyline points="11 6 5 12 11 18" /></>,
  arrow_right_alt: () => <><line x1="4" y1="12" x2="18" y2="12" /><polyline points="13 7 18 12 13 17" /></>,
  arrow_outward: () => <><line x1="7" y1="17" x2="17" y2="7" /><polyline points="9 7 17 7 17 15" /></>,
  arrow_upward: () => <><line x1="12" y1="19" x2="12" y2="6" /><polyline points="6 12 12 6 18 12" /></>,
  arrow_downward: () => <><line x1="12" y1="5" x2="12" y2="18" /><polyline points="6 12 12 18 18 12" /></>,
  remove: () => <line x1="5" y1="12" x2="19" y2="12" />,
  add: () => <><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></>,

  check: () => <polyline points="5 12.5 10 17.5 19 7" />,
  refresh: () => <><path d="M20 12a8 8 0 1 1-2.6-5.9" /><polyline points="20 4 20 9 15 9" /></>,

  /* ---- product areas ---- */
  storefront: () => <><path d="M4 10v9h16v-9" /><path d="M3.5 6.5h17L21.5 10a2.4 2.4 0 0 1-4.8 0 2.4 2.4 0 0 1-4.7 0 2.4 2.4 0 0 1-4.7 0 2.4 2.4 0 0 1-4.8 0Z" /><path d="M10 19v-5h4v5" /></>,
  inventory_2: () => <><rect x="3.5" y="7.5" width="17" height="12" rx="1.6" /><line x1="3.5" y1="11.5" x2="20.5" y2="11.5" /><path d="M10 15h4" /><path d="M6 7.5 7.5 4.5h9L18 7.5" /></>,
  location_city: () => <><path d="M4 20V9.5l5-3v13.5" /><path d="M9 20V4.5l6 2.5V20" /><path d="M15 20v-8l5 2v6" /><line x1="3" y1="20" x2="21" y2="20" /></>,
  local_laundry_service: () => <><rect x="5" y="3.5" width="14" height="17" rx="2.2" /><circle cx="12" cy="13.5" r="4" /><line x1="8" y1="7" x2="9.5" y2="7" /><line x1="14.5" y1="7" x2="16" y2="7" /></>,
  more_horiz: () => <><circle cx="6" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="18" cy="12" r="1.4" /></>,

  grid_view: () => <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
  tune: () => <><line x1="4" y1="8" x2="20" y2="8" /><line x1="4" y1="16" x2="20" y2="16" /><circle cx="9" cy="8" r="2.4" /><circle cx="15" cy="16" r="2.4" /></>,
  compare_arrows: () => <><polyline points="7 7 4 10 7 13" /><line x1="4" y1="10" x2="15" y2="10" /><polyline points="17 11 20 14 17 17" /><line x1="20" y1="14" x2="9" y2="14" /></>,
  trending_up: () => <><polyline points="3 16 9.5 9.5 13.5 13.5 21 6" /><polyline points="15 6 21 6 21 12" /></>,
  analytics: () => <><line x1="4" y1="20" x2="20" y2="20" /><rect x="5.5" y="11" width="3.4" height="6" rx="1" /><rect x="10.8" y="6" width="3.4" height="11" rx="1" /><rect x="16.1" y="13.5" width="3.4" height="3.5" rx="1" /></>,
  bar_chart: () => <><line x1="4" y1="20" x2="20" y2="20" /><rect x="5.5" y="11" width="3.4" height="6" rx="1" /><rect x="10.8" y="6" width="3.4" height="11" rx="1" /><rect x="16.1" y="13.5" width="3.4" height="3.5" rx="1" /></>,
  show_chart: () => <><polyline points="3 17 8.5 11.5 12.5 15 21 6.5" /><line x1="3" y1="20.5" x2="21" y2="20.5" /></>,
  table_rows: () => <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><line x1="3.5" y1="9.5" x2="20.5" y2="9.5" /><line x1="3.5" y1="14.5" x2="20.5" y2="14.5" /></>,
  query_stats: () => <><polyline points="3 15 7.5 10.5 11 13.5 15.5 8" /><circle cx="16.5" cy="15.5" r="3.5" /><line x1="19" y1="18" x2="21.5" y2="20.5" /></>,
  payments: () => <><rect x="2.5" y="6" width="19" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /><line x1="6" y1="12" x2="6.01" y2="12" /><line x1="18" y1="12" x2="18.01" y2="12" /></>,
  auto_awesome: () => <><path d="M12 3.5 13.8 9 19.5 10.5 13.8 12 12 17.5 10.2 12 4.5 10.5 10.2 9Z" /><path d="M18.5 16.5 19.2 18.8 21.5 19.5 19.2 20.2 18.5 22.5 17.8 20.2 15.5 19.5 17.8 18.8Z" /></>,
  science: () => <><path d="M10 3v6.2L5.4 17.4A2 2 0 0 0 7.1 20.5h9.8a2 2 0 0 0 1.7-3.1L14 9.2V3" /><line x1="9" y1="3" x2="15" y2="3" /><line x1="7.6" y1="15" x2="16.4" y2="15" /></>,
  calculate: () => <><rect x="4.5" y="3.5" width="15" height="17" rx="2.5" /><line x1="8" y1="8" x2="16" y2="8" /><line x1="8.5" y1="12.5" x2="11.5" y2="12.5" /><line x1="8.5" y1="16.5" x2="11.5" y2="16.5" /><line x1="13" y1="12.5" x2="16" y2="12.5" /><line x1="13" y1="16.5" x2="16" y2="16.5" /></>,
  location_on: () => <><path d="M12 21c4-4.4 6-7.6 6-10.3A6 6 0 0 0 6 10.7C6 13.4 8 16.6 12 21Z" /><circle cx="12" cy="10.5" r="2.3" /></>,
  add_circle: () => <><circle cx="12" cy="12" r="8.5" /><line x1="12" y1="8.5" x2="12" y2="15.5" /><line x1="8.5" y1="12" x2="15.5" y2="12" /></>,
  info: () => <><circle cx="12" cy="12" r="8.5" /><line x1="12" y1="11" x2="12" y2="16.5" /><circle cx="12" cy="7.8" r="0.9" fill="currentColor" stroke="none" /></>,
  search: () => <><circle cx="10.5" cy="10.5" r="6.5" /><line x1="15.4" y1="15.4" x2="20.5" y2="20.5" /></>,
  filter_list: () => <><line x1="4" y1="7" x2="20" y2="7" /><line x1="7" y1="12" x2="17" y2="12" /><line x1="10" y1="17" x2="14" y2="17" /></>,

  /* ---- categories ---- */
  shopping_basket: () => <><path d="M3.5 9h17l-1.6 9.2a2 2 0 0 1-2 1.8H7.1a2 2 0 0 1-2-1.8Z" /><path d="M8.5 9 11 4" /><path d="M15.5 9 13 4" /></>,
  nutrition: () => <><path d="M12 20c-4 0-7-3.2-7-7.5C5 8.8 8 6 12 6s7 2.8 7 6.5c0 4.3-3 7.5-7 7.5Z" /><path d="M12 6c0-1.7 1.2-3 3-3.2" /></>,
  home_work: () => <><path d="M3 20V9.8L9.5 5l6.5 4.8V20" /><rect x="7" y="14" width="5" height="6" /><path d="M16 20V4h5v16" /><line x1="18" y1="8" x2="19" y2="8" /><line x1="18" y1="12" x2="19" y2="12" /></>,
  directions_car: () => <><path d="M4 16v2.5" /><path d="M20 16v2.5" /><path d="M3.5 16v-4l2-5h13l2 5v4Z" /><line x1="5.5" y1="11.5" x2="18.5" y2="11.5" /><circle cx="7.5" cy="16" r="1.1" fill="currentColor" stroke="none" /><circle cx="16.5" cy="16" r="1.1" fill="currentColor" stroke="none" /></>,
  directions_bus: () => <><rect x="5" y="3.5" width="14" height="14" rx="2.5" /><line x1="5" y1="12" x2="19" y2="12" /><circle cx="8.5" cy="14.8" r="1" fill="currentColor" stroke="none" /><circle cx="15.5" cy="14.8" r="1" fill="currentColor" stroke="none" /><line x1="8" y1="17.5" x2="8" y2="20" /><line x1="16" y1="17.5" x2="16" y2="20" /></>,
  local_gas_station: () => <><path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h6A1.5 1.5 0 0 1 14 5.5V20" /><line x1="3.5" y1="20" x2="15.5" y2="20" /><line x1="6.5" y1="9" x2="12.5" y2="9" /><path d="M14 9h3a1.5 1.5 0 0 1 1.5 1.5v5A1.6 1.6 0 0 0 20 17" /></>,
  car_repair: () => <><path d="M4 17v2" /><path d="M20 17v2" /><path d="M3.5 17v-3.5l1.8-4.5h13.4l1.8 4.5V17Z" /><circle cx="7.5" cy="14.5" r="1" fill="currentColor" stroke="none" /><circle cx="16.5" cy="14.5" r="1" fill="currentColor" stroke="none" /><path d="M9 6.5 12 3.5l3 3" /></>,
  bolt: () => <path d="M13.5 3 6 13.2h4.8L10 21l7.5-10.2h-4.8Z" />,
  local_fire_department: () => <><path d="M12 20.5c-3 0-5.3-2.2-5.3-5 0-3.4 3.3-5 4.3-9 2.3 2.2 2.6 3.7 2.6 5 1-.6 1.4-1.6 1.4-2.6 1.4 1.6 2.3 3.8 2.3 6.6 0 2.8-2.3 5-5.3 5Z" /></>,
  water_drop: () => <path d="M12 3.5c3.3 3.8 5.5 6.6 5.5 9.4a5.5 5.5 0 0 1-11 0c0-2.8 2.2-5.6 5.5-9.4Z" />,
  wifi: () => <><path d="M2.8 8.8a14 14 0 0 1 18.4 0" /><path d="M6 12.2a9.2 9.2 0 0 1 12 0" /><path d="M9.2 15.6a4.6 4.6 0 0 1 5.6 0" /><circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none" /></>,
  smartphone: () => <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><line x1="10.5" y1="18.5" x2="13.5" y2="18.5" /></>,

  directions_walk: () => <><circle cx="13" cy="4" r="2" /><path d="M11 21l1.5-6-2.5-2.5V8l4 1.5 2 3" /><path d="M10 12l-2 4" /><path d="M14.5 15L17 21" /></>,
  alt_route: () => <><path d="M5 21V9a4 4 0 0 1 4-4h2" /><path d="M19 21v-6" /><path d="M16 8l3-3 3 3" /><path d="M19 5v4a4 4 0 0 1-4 4h-2" /></>,

  /* Appearance controls. Same 24px grid, same 2px stroke as the rest. */
  sun: () => (
    <>
      <circle cx="12" cy="12" r="4.2" />
      <line x1="12" y1="2.5" x2="12" y2="4.8" />
      <line x1="12" y1="19.2" x2="12" y2="21.5" />
      <line x1="2.5" y1="12" x2="4.8" y2="12" />
      <line x1="19.2" y1="12" x2="21.5" y2="12" />
      <line x1="5.3" y1="5.3" x2="6.9" y2="6.9" />
      <line x1="17.1" y1="17.1" x2="18.7" y2="18.7" />
      <line x1="5.3" y1="18.7" x2="6.9" y2="17.1" />
      <line x1="17.1" y1="6.9" x2="18.7" y2="5.3" />
    </>
  ),
  moon: () => <path d="M20 14.2A8.4 8.4 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2Z" />,
  router: () => <><rect x="3.5" y="13" width="17" height="7" rx="2" /><circle cx="7.5" cy="16.5" r="1" fill="currentColor" stroke="none" /><line x1="11" y1="16.5" x2="17" y2="16.5" /><path d="M8.5 9.5a5 5 0 0 1 7 0" /><path d="M6 6.8a8.6 8.6 0 0 1 12 0" /></>,
  account_balance: () => <><path d="M4 9.5 12 4l8 5.5" /><line x1="3.5" y1="20" x2="20.5" y2="20" /><line x1="6.5" y1="11.5" x2="6.5" y2="17" /><line x1="10.5" y1="11.5" x2="10.5" y2="17" /><line x1="13.5" y1="11.5" x2="13.5" y2="17" /><line x1="17.5" y1="11.5" x2="17.5" y2="17" /></>,
  account_balance_wallet: () => <><rect x="3.5" y="5.5" width="17" height="14" rx="2.5" /><path d="M16 11h4.5v4H16a2 2 0 0 1 0-4Z" /></>,
  school: () => <><path d="M12 4 22 9l-10 5L2 9Z" /><path d="M6.5 11.3V16c0 1.4 2.5 2.6 5.5 2.6s5.5-1.2 5.5-2.6v-4.7" /></>,
  health_and_safety: () => <><path d="M12 3.2 19.5 6v6c0 4.2-3 7.3-7.5 8.8C7.5 19.3 4.5 16.2 4.5 12V6Z" /><line x1="12" y1="8.5" x2="12" y2="14.5" /><line x1="9" y1="11.5" x2="15" y2="11.5" /></>,
  restaurant: () => <><path d="M6 3v7a2.5 2.5 0 0 0 5 0V3" /><line x1="8.5" y1="10.5" x2="8.5" y2="21" /><path d="M17 3c-1.5 1.2-2 3-2 5s.7 3 2 3.2V21" /></>,
  local_bar: () => <><path d="M4.5 5h15l-7.5 8Z" /><line x1="12" y1="13" x2="12" y2="20" /><line x1="8.5" y1="20" x2="15.5" y2="20" /></>,
  chair: () => <><path d="M6 11V6.5A2.5 2.5 0 0 1 8.5 4h7A2.5 2.5 0 0 1 18 6.5V11" /><rect x="4.5" y="11" width="15" height="4" rx="1.5" /><line x1="7" y1="15" x2="7" y2="20" /><line x1="17" y1="15" x2="17" y2="20" /></>,
  soap: () => <><rect x="5" y="10.5" width="14" height="9.5" rx="2.5" /><path d="M9 10.5V8a3 3 0 0 1 6 0v2.5" /><circle cx="12" cy="4.5" r="1.2" /></>,
  apparel: () => <><path d="M8.5 3.5 4 6.5l2 3.5 2-1.2V20h8V8.8l2 1.2 2-3.5-4.5-3Z" /><path d="M9 3.5a3 3 0 0 0 6 0" /></>,
  sports_esports: () => <><rect x="3" y="8" width="18" height="9" rx="4.5" /><line x1="7" y1="12.5" x2="10" y2="12.5" /><line x1="8.5" y1="11" x2="8.5" y2="14" /><circle cx="15.5" cy="11.5" r="1" fill="currentColor" stroke="none" /><circle cx="17.5" cy="13.5" r="1" fill="currentColor" stroke="none" /></>,
  egg: () => <path d="M12 3.5c3 0 5.5 4.6 5.5 8.6a5.5 5.5 0 0 1-11 0c0-4 2.5-8.6 5.5-8.6Z" />,
  grocery: () => <><path d="M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8Z" /><path d="M9 7V5.5a3 3 0 0 1 6 0V7" /></>,
  shield: () => <path d="M12 3.2 19.5 6v6c0 4.2-3 7.3-7.5 8.8C7.5 19.3 4.5 16.2 4.5 12V6Z" />,
  savings: () => <><circle cx="12" cy="12.5" r="6.5" /><line x1="8" y1="18.5" x2="8" y2="20.5" /><line x1="16" y1="18.5" x2="16" y2="20.5" /><circle cx="14.5" cy="10.5" r="0.9" fill="currentColor" stroke="none" /></>,

  /* ---- appliances: the ZESA picker ----
     Drawn on the same 24 grid as everything else, so a wall of them reads
     as one set rather than thirteen borrowed pictures. */
  kitchen: () => <><rect x="4.5" y="3" width="15" height="18" rx="2.2" /><line x1="4.5" y1="11" x2="19.5" y2="11" /><line x1="8" y1="6.5" x2="8" y2="8" /><line x1="8" y1="14" x2="8" y2="16" /></>,
  lightbulb: () => <><path d="M12 3a5.5 5.5 0 0 0-3.3 9.9c.6.5.9 1.1.9 1.8v.8h4.8v-.8c0-.7.3-1.3.9-1.8A5.5 5.5 0 0 0 12 3Z" /><line x1="10" y1="18.5" x2="14" y2="18.5" /><line x1="10.8" y1="21" x2="13.2" y2="21" /></>,
  tv: () => <><rect x="3" y="4.5" width="18" height="12.5" rx="2" /><line x1="8.5" y1="20.5" x2="15.5" y2="20.5" /></>,
  microwave: () => <><rect x="2.5" y="5.5" width="19" height="13" rx="2" /><line x1="15.5" y1="5.5" x2="15.5" y2="18.5" /><rect x="5" y="8.5" width="8" height="7" rx="1" /><line x1="18.5" y1="9" x2="18.5" y2="11" /><circle cx="18.5" cy="15" r="1.2" /></>,
  coffee: () => <><path d="M4.5 8.5h12v6a4.5 4.5 0 0 1-4.5 4.5H9a4.5 4.5 0 0 1-4.5-4.5Z" /><path d="M16.5 10.5h1.8a2.4 2.4 0 0 1 0 4.8h-1.8" /><line x1="8" y1="3" x2="8" y2="5.5" /><line x1="12" y1="3" x2="12" y2="5.5" /></>,
  /* A clothes iron: flat sole, sloped nose, handle over the top. Without
     the handle it reads as a computer mouse. */
  iron: () => <><path d="M3 16.5h13.5a4 4 0 0 0 4-4v-2a3 3 0 0 0-3-3h-6.8a5.5 5.5 0 0 0-5 3.2L3 16.5Z" /><path d="M8 7.5V6.8A2.8 2.8 0 0 1 10.8 4h4.4" /><line x1="3" y1="19.5" x2="16.5" y2="19.5" /></>,
  mode_fan: () => <><circle cx="12" cy="12" r="2" /><path d="M12 10c0-3.5-1-6-3.2-6C6.9 4 6 5.8 6.6 7.6 7.4 9.9 9.4 10.9 12 10Z" /><path d="M14 12c3.5 0 6-1 6-3.2 0-1.9-1.8-2.8-3.6-2.2-2.3.8-3.3 2.8-2.4 5.4Z" /><path d="M12 14c0 3.5 1 6 3.2 6 1.9 0 2.8-1.8 2.2-3.6-.8-2.3-2.8-3.3-5.4-2.4Z" /><path d="M10 12c-3.5 0-6 1-6 3.2 0 1.9 1.8 2.8 3.6 2.2 2.3-.8 3.3-2.8 2.4-5.4Z" /></>,
  ac_unit: () => <><rect x="2.5" y="5" width="19" height="9" rx="2.2" /><line x1="2.5" y1="11" x2="21.5" y2="11" /><path d="M7 17c0 1.4 1 2.4 2.4 2.4" /><path d="M12 17c0 1.4 1 2.4 2.4 2.4" /><path d="M17 17c0 1.4-1 2.4-2.4 2.4" /></>,
  water_pump: () => <><rect x="6.5" y="9.5" width="11" height="11" rx="2" /><path d="M9.5 9.5V7a2.5 2.5 0 0 1 5 0v2.5" /><line x1="17.5" y1="13" x2="21" y2="13" /><line x1="3" y1="13" x2="6.5" y2="13" /><circle cx="12" cy="15" r="2.2" /></>,

  /* ---- data & status ---- */
  currency_exchange: () => <><path d="M4.5 9a8 8 0 0 1 13-3.5" /><polyline points="18 2.5 18 6 14.5 6" /><path d="M19.5 15a8 8 0 0 1-13 3.5" /><polyline points="6 21.5 6 18 9.5 18" /><path d="M13.5 9.5h-3a1.5 1.5 0 0 0 0 3h1.5a1.5 1.5 0 0 1 0 3h-3" /><line x1="12" y1="8" x2="12" y2="17" /></>,
  balance: () => <><line x1="12" y1="4" x2="12" y2="20" /><line x1="7" y1="20" x2="17" y2="20" /><line x1="4" y1="7.5" x2="20" y2="7.5" /><path d="M4 7.5 1.8 13.5a2.6 2.6 0 0 0 4.4 0Z" /><path d="M20 7.5 17.8 13.5a2.6 2.6 0 0 0 4.4 0Z" /></>,
  database: () => <><ellipse cx="12" cy="6" rx="7.5" ry="3" /><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6" /><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3" /></>,
  check_circle: () => <><circle cx="12" cy="12" r="8.5" /><polyline points="8.3 12.2 11 14.9 15.9 9.9" /></>,
  error: () => <><circle cx="12" cy="12" r="8.5" /><line x1="12" y1="7.6" x2="12" y2="13" /><circle cx="12" cy="16.2" r="0.9" fill="currentColor" stroke="none" /></>,
  block: () => <><circle cx="12" cy="12" r="8.5" /><line x1="6" y1="18" x2="18" y2="6" /></>,
  help: () => <><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2-2.4 3.5" /><circle cx="12" cy="16.6" r="0.9" fill="currentColor" stroke="none" /></>,
  radio_button_unchecked: () => <circle cx="12" cy="12" r="8.5" />,
  flag: () => <><line x1="6" y1="3.5" x2="6" y2="21" /><path d="M6 5h11l-2.2 3.6L17 12.5H6Z" /></>,
  pause: () => <><line x1="9.5" y1="6" x2="9.5" y2="18" /><line x1="14.5" y1="6" x2="14.5" y2="18" /></>,
  volume_off: () => <><path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3Z" /><line x1="15" y1="9.5" x2="20" y2="14.5" /><line x1="20" y1="9.5" x2="15" y2="14.5" /></>,
  swap_horiz: () => <><polyline points="7 7 4 10 7 13" /><line x1="4" y1="10" x2="14" y2="10" /><polyline points="17 11 20 14 17 17" /><line x1="20" y1="14" x2="10" y2="14" /></>,
  person: () => <><circle cx="12" cy="8.2" r="3.6" /><path d="M5 20c0-3.6 3.1-5.8 7-5.8s7 2.2 7 5.8" /></>,
  verified: () => <><path d="M12 2.8 14.4 5l3.1-.4.6 3.1 2.6 1.7-1.5 2.8 1.5 2.8-2.6 1.7-.6 3.1-3.1-.4L12 21.2 9.6 19l-3.1.4-.6-3.1L3.3 14.6l1.5-2.8-1.5-2.8 2.6-1.7.6-3.1L9.6 5Z" /><polyline points="8.6 12 10.9 14.3 15.4 9.8" /></>,
  schedule: () => <><circle cx="12" cy="12" r="8.5" /><polyline points="12 7 12 12.3 15.5 14.3" /></>,
  history: () => <><path d="M3.8 12a8.2 8.2 0 1 0 2.6-6" /><polyline points="3 3.5 3 7.5 7 7.5" /><polyline points="12 7.5 12 12.3 15.5 14.3" /></>,
  warning: () => <><path d="M12 4.2 21 19.4H3Z" /><line x1="12" y1="10" x2="12" y2="14.2" /><circle cx="12" cy="16.8" r="0.9" fill="currentColor" stroke="none" /></>,
  group: () => <><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5" /><path d="M16 5.8a3.2 3.2 0 0 1 0 5.4" /><path d="M17 14.9c2 .6 3.5 2.4 3.5 4.6" /></>,
  inbox: () => <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M3.5 13.5H8a1 1 0 0 1 1 1 3 3 0 0 0 6 0 1 1 0 0 1 1-1h4.5" /></>,
  receipt_long: () => <><path d="M6 3.5h12v17l-2.4-1.6-2.4 1.6-2.4-1.6-2.4 1.6L6 18.9Z" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="9" y1="12" x2="15" y2="12" /></>,
  public: () => <><circle cx="12" cy="12" r="8.5" /><ellipse cx="12" cy="12" rx="3.6" ry="8.5" /><line x1="3.6" y1="9.2" x2="20.4" y2="9.2" /><line x1="3.6" y1="14.8" x2="20.4" y2="14.8" /></>,
  sell: () => <><path d="M11.2 3.5H20v8.8l-8.4 8.4a2 2 0 0 1-2.8 0l-6-6a2 2 0 0 1 0-2.8Z" /><circle cx="16.2" cy="7.8" r="1.4" /></>,
  label: () => <><path d="M3.5 6.5h11l5 5.5-5 5.5h-11Z" /></>,
  visibility: () => <><path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
  calendar_month: () => <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><line x1="3.5" y1="9.5" x2="20.5" y2="9.5" /><line x1="8" y1="2.8" x2="8" y2="6" /><line x1="16" y1="2.8" x2="16" y2="6" /></>,
  bookmark: () => <path d="M6.5 3.5h11v17l-5.5-4-5.5 4Z" />,
}

export type IconName = keyof typeof ICONS

export function Icon({
  name,
  size = 20,
  fill = false,
  className = '',
  style,
  strokeWidth,
}: {
  name: string
  size?: number
  /** Adds a soft tinted fill behind the stroke for emphasis states. */
  fill?: boolean
  className?: string
  style?: CSSProperties
  strokeWidth?: number
}) {
  const draw = ICONS[name]
  if (!draw) {
    // An unknown name renders nothing rather than leaking the name as text.
    return <span aria-hidden="true" style={{ width: size, height: size, display: 'inline-block', ...style }} />
  }

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth ?? (size <= 16 ? 2.1 : 1.85)}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ display: 'block', flexShrink: 0, ...(fill ? { fillOpacity: 0.14, fill: 'currentColor' } : null), ...style }}
    >
      {draw({})}
    </svg>
  )
}
