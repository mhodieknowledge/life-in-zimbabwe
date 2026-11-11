/**
 * ZiMINDEX — Material 3 component primitives.
 *
 * Built on the token layer in globals.css. Nothing here hard-codes a colour,
 * radius, duration or shadow; everything resolves to a token so light and
 * dark stay in step and the system can be retuned in one place.
 */
import type { ReactNode, CSSProperties } from 'react'
import Link from '@/components/ui/Link'

export { Icon, type IconName } from './Icon'
import { Icon } from './Icon'

/* ------------------------------------------------------------------ */
/* Button                                                              */
/* ------------------------------------------------------------------ */

type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text' | 'elevated'
type ButtonSize = 'sm' | 'md' | 'lg'

const BTN_SIZE: Record<ButtonSize, CSSProperties> = {
  sm: { height: 36, padding: '0 14px', fontSize: 13, gap: 6 },
  md: { height: 44, padding: '0 20px', fontSize: 14.5, gap: 8 },
  lg: { height: 52, padding: '0 26px', fontSize: 15.5, gap: 9 },
}

function buttonStyle(variant: ButtonVariant, size: ButtonSize, full?: boolean): CSSProperties {
  const base: CSSProperties = {
    ...BTN_SIZE[size],
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'var(--radius-full)',
    fontWeight: 600,
    letterSpacing: '-0.008em',
    cursor: 'pointer',
    border: '1px solid transparent',
    whiteSpace: 'nowrap',
    width: full ? '100%' : undefined,
    transition: 'background var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease), transform var(--dur-fast) var(--ease)',
  }

  switch (variant) {
    case 'filled':
      return { ...base, background: 'var(--primary)', color: 'var(--on-primary)' }
    case 'tonal':
      return { ...base, background: 'var(--primary-container)', color: 'var(--on-primary-container)' }
    case 'outlined':
      return { ...base, background: 'transparent', color: 'var(--text)', borderColor: 'var(--border-strong)' }
    case 'elevated':
      return { ...base, background: 'var(--bg)', color: 'var(--primary)', boxShadow: 'var(--elev-1)' }
    case 'text':
      return { ...base, background: 'transparent', color: 'var(--primary)', padding: size === 'sm' ? '0 8px' : '0 12px' }
  }
}

export function Button({
  children,
  variant = 'filled',
  size = 'md',
  icon,
  trailingIcon,
  href,
  onClick,
  type = 'button',
  full,
  disabled,
  className = '',
  ariaLabel,
}: {
  children?: ReactNode
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: string
  trailingIcon?: string
  href?: string
  onClick?: () => void
  type?: 'button' | 'submit'
  full?: boolean
  disabled?: boolean
  className?: string
  ariaLabel?: string
}) {
  const content = (
    <>
      {icon && <Icon name={icon} size={size === 'sm' ? 17 : 19} />}
      {children}
      {trailingIcon && <Icon name={trailingIcon} size={size === 'sm' ? 17 : 19} />}
    </>
  )

  const style = { ...buttonStyle(variant, size, full), ...(disabled ? { opacity: 0.45, cursor: 'not-allowed' } : null) }

  if (href && !disabled) {
    return (
      <Link href={href} style={style} className={`liz-btn liz-btn--${variant} ${className}`} aria-label={ariaLabel}>
        {content}
      </Link>
    )
  }

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={style}
      className={`liz-btn liz-btn--${variant} ${className}`}
      aria-label={ariaLabel}
    >
      {content}
    </button>
  )
}

/** Circular icon-only button, for toolbars and sheet dismissal. */
export function IconButton({
  icon,
  label,
  href,
  onClick,
  size = 40,
  variant = 'standard',
  type = 'button',
}: {
  icon: string
  label: string
  href?: string
  onClick?: () => void
  size?: number
  variant?: 'standard' | 'tonal' | 'outlined'
  type?: 'button' | 'submit'
}) {
  const style: CSSProperties = {
    width: size,
    height: size,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 'var(--radius-full)',
    cursor: 'pointer',
    color: 'var(--text-2)',
    background: variant === 'tonal' ? 'var(--surface-2)' : 'transparent',
    border: variant === 'outlined' ? '1px solid var(--border-strong)' : '1px solid transparent',
    transition: 'background var(--dur-fast) var(--ease), color var(--dur-fast) var(--ease)',
  }

  const inner = <Icon name={icon} size={Math.round(size * 0.5)} />

  if (href) {
    return (
      <Link href={href} aria-label={label} title={label} style={style} className="liz-iconbtn">
        {inner}
      </Link>
    )
  }
  return (
    <button type={type} onClick={onClick} aria-label={label} title={label} style={style} className="liz-iconbtn">
      {inner}
    </button>
  )
}

/* ------------------------------------------------------------------ */
/* Surfaces                                                            */
/* ------------------------------------------------------------------ */

export function Card({
  children,
  variant = 'outlined',
  padding = 20,
  href,
  className = '',
  style,
  interactive,
}: {
  children: ReactNode
  variant?: 'filled' | 'outlined' | 'elevated'
  padding?: number | string
  href?: string
  className?: string
  style?: CSSProperties
  interactive?: boolean
}) {
  /* No strokes. A card is told apart from the page by its surface, not
     by a hairline — a page of outlined boxes reads as a form. "outlined"
     survives as a name because dozens of call sites pass it; it now
     means the same soft surface as "filled". */
  const base: CSSProperties = {
    borderRadius: 'var(--radius-md)',
    padding,
    background: variant === 'elevated' ? 'var(--bg)' : 'var(--surface)',
    boxShadow: variant === 'elevated' ? 'var(--elev-1)' : undefined,
    transition: 'box-shadow var(--dur) var(--ease), transform var(--dur) var(--ease), border-color var(--dur) var(--ease)',
    ...style,
  }

  if (href) {
    return (
      <Link href={href} style={base} className={`liz-card liz-card--link ${className}`}>
        {children}
      </Link>
    )
  }
  return (
    <div style={base} className={`liz-card ${interactive ? 'liz-card--link' : ''} ${className}`}>
      {children}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Chips                                                               */
/* ------------------------------------------------------------------ */

export type ChipTone = 'neutral' | 'primary' | 'positive' | 'caution' | 'critical' | 'accent'

const CHIP_TONE: Record<ChipTone, CSSProperties> = {
  neutral:  { background: 'var(--surface-2)', color: 'var(--text-2)' },
  primary:  { background: 'var(--primary-container)', color: 'var(--on-primary-container)' },
  positive: { background: 'var(--positive-bg)', color: 'var(--positive)' },
  caution:  { background: 'var(--caution-bg)', color: 'var(--caution)' },
  critical: { background: 'var(--critical-bg)', color: 'var(--critical)' },
  accent:   { background: 'color-mix(in srgb, var(--accent) 18%, transparent)', color: 'var(--caution)' },
}

export function Chip({
  children,
  tone = 'neutral',
  icon,
  size = 'md',
  title,
}: {
  children: ReactNode
  tone?: ChipTone
  icon?: string
  size?: 'sm' | 'md'
  title?: string
}) {
  return (
    <span
      title={title}
      style={{
        ...CHIP_TONE[tone],
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        height: size === 'sm' ? 22 : 26,
        padding: size === 'sm' ? '0 8px' : '0 10px',
        borderRadius: 'var(--radius-xs)',
        fontSize: size === 'sm' ? 11 : 12,
        fontWeight: 600,
        letterSpacing: '0.01em',
        whiteSpace: 'nowrap',
      }}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 12 : 14} />}
      {children}
    </span>
  )
}

/** Filter chip — a link that reads as selected/unselected. */
export function FilterChip({
  children,
  selected,
  href,
  count,
}: {
  children: ReactNode
  selected?: boolean
  href: string
  count?: number
}) {
  return (
    <Link
      href={href}
      scroll={false}
      className="liz-filterchip"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 36,
        padding: '0 14px',
        borderRadius: 'var(--radius-full)',
        fontSize: 13.5,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        border: '1px solid',
        borderColor: selected ? 'transparent' : 'var(--border-strong)',
        background: selected ? 'var(--surface-inverse)' : 'transparent',
        color: selected ? 'var(--bg)' : 'var(--text-2)',
        transition: 'all var(--dur-fast) var(--ease)',
      }}
      aria-current={selected ? 'true' : undefined}
    >
      {children}
      {count != null && (
        <span className="num" style={{ opacity: 0.6, fontWeight: 500 }}>
          {count}
        </span>
      )}
    </Link>
  )
}

/** Segmented control — mutually exclusive options, iOS-flavoured. */
export function Segmented({
  options,
  value,
  size = 'md',
}: {
  options: { value: string; label: string; href: string; icon?: string }[]
  value: string
  size?: 'sm' | 'md'
}) {
  const h = size === 'sm' ? 34 : 40
  return (
    <div
      role="tablist"
      style={{
        display: 'inline-flex',
        padding: 3,
        gap: 2,
        background: 'var(--surface-2)',
        borderRadius: 'var(--radius-full)',
        maxWidth: '100%',
        overflowX: 'auto',
      }}
      className="scroll-x"
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <Link
            key={o.value}
            href={o.href}
            role="tab"
            aria-selected={on}
            scroll={false}
            className="liz-tab"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              height: h,
              padding: size === 'sm' ? '0 14px' : '0 18px',
              borderRadius: 'var(--radius-full)',
              fontSize: size === 'sm' ? 13 : 13.5,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              background: on ? 'var(--bg)' : 'transparent',
              color: on ? 'var(--text)' : 'var(--text-2)',
              boxShadow: on ? 'var(--elev-1)' : undefined,
              transition: 'all var(--dur) var(--ease)',
            }}
          >
            {o.icon && <Icon name={o.icon} size={16} />}
            {o.label}
          </Link>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Structure                                                           */
/* ------------------------------------------------------------------ */

export function SectionHeader({
  title,
  subtitle,
  action,
  actionHref,
  id,
}: {
  title: string
  subtitle?: string
  action?: string
  actionHref?: string
  id?: string
}) {
  return (
    <div
      id={id}
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        gap: 16,
        marginBottom: 16,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <h2 className="t-h2">{title}</h2>
        {subtitle && (
          <p className="t-sm" style={{ color: 'var(--text-2)', marginTop: 4 }}>
            {subtitle}
          </p>
        )}
      </div>
      {action && actionHref && (
        <Link
          href={actionHref}
          className="t-sm liz-section-action"
          style={{
            color: 'var(--primary)',
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {action}
          <Icon name="chevron_right" size={16} />
        </Link>
      )}
    </div>
  )
}

/** Page header: title, current value, status chips, primary action. */
export function PageHeader({
  eyebrow,
  title,
  metric,
  metricUnit,
  chips,
  action,
  breadcrumb,
}: {
  eyebrow?: string
  title: string
  metric?: ReactNode
  metricUnit?: string
  chips?: ReactNode
  action?: ReactNode
  breadcrumb?: { label: string; href: string }[]
}) {
  return (
    <header style={{ paddingTop: 24, paddingBottom: 8 }}>
      {breadcrumb && breadcrumb.length > 0 && (
        <nav aria-label="Breadcrumb" style={{ marginBottom: 12 }}>
          <ol style={{ display: 'flex', gap: 6, listStyle: 'none', margin: 0, padding: 0, alignItems: 'center' }}>
            {breadcrumb.map((b, i) => (
              <li key={b.href} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {i > 0 && <Icon name="chevron_right" size={14} style={{ color: 'var(--text-3)' }} />}
                <Link href={b.href} className="t-sm liz-crumb" style={{ color: 'var(--text-2)' }}>
                  {b.label}
                </Link>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {eyebrow && <p className="t-label" style={{ marginBottom: 8 }}>{eyebrow}</p>}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20 }}>
        <div style={{ minWidth: 0 }}>
          <h1 className="t-h1">{title}</h1>
          {metric != null && (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 10 }}>
              <span className="t-metric-lg num">{metric}</span>
              {metricUnit && <span className="t-sm" style={{ color: 'var(--text-2)' }}>{metricUnit}</span>}
            </div>
          )}
          {chips && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>{chips}</div>
          )}
        </div>
        {action && <div style={{ flexShrink: 0 }}>{action}</div>}
      </div>
    </header>
  )
}

/* ------------------------------------------------------------------ */
/* States                                                              */
/* ------------------------------------------------------------------ */

export function EmptyState({
  icon = 'inbox',
  title,
  action,
  actionHref,
  secondary,
  secondaryHref,
}: {
  icon?: string
  title: string
  action?: string
  actionHref?: string
  secondary?: string
  secondaryHref?: string
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        padding: '52px 20px',
        textAlign: 'center',
        background: 'var(--surface)',
        borderRadius: 'var(--radius-md)',
      }}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 52,
          height: 52,
          borderRadius: 'var(--radius-full)',
          background: 'var(--surface-2)',
          color: 'var(--text-3)',
        }}
      >
        <Icon name={icon} size={26} />
      </span>
      <p className="t-h3">{title}</p>
      {(action || secondary) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          {action && actionHref && <Button href={actionHref} variant="filled" size="sm">{action}</Button>}
          {secondary && secondaryHref && (
            <Button href={secondaryHref} variant="text" size="sm" trailingIcon="arrow_forward">{secondary}</Button>
          )}
        </div>
      )}
    </div>
  )
}

export function Skeleton({ height = 16, width = '100%', radius = 'var(--radius-sm)' }: { height?: number | string; width?: number | string; radius?: string }) {
  return <div className="skeleton" style={{ height, width, borderRadius: radius }} />
}

/* ------------------------------------------------------------------ */
/* Disclosure — the mechanism that keeps explanation off the main screen */
/* ------------------------------------------------------------------ */

/**
 * Details disclosure styled as a Material row.
 *
 * This is how the product keeps methodology, derivations and sources
 * available without putting them in the primary hierarchy.
 */
export function Disclosure({
  label,
  icon = 'expand_more',
  children,
  defaultOpen,
  tone = 'default',
}: {
  label: string
  icon?: string
  children: ReactNode
  defaultOpen?: boolean
  tone?: 'default' | 'quiet'
}) {
  return (
    <details className="liz-disclosure" open={defaultOpen}>
      <summary
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          cursor: 'pointer',
          listStyle: 'none',
          padding: tone === 'quiet' ? '8px 0' : '12px 0',
          fontSize: 13.5,
          fontWeight: 600,
          color: tone === 'quiet' ? 'var(--text-2)' : 'var(--primary)',
          userSelect: 'none',
        }}
      >
        <Icon name={icon} size={18} className="liz-disclosure__chevron" />
        {label}
      </summary>
      <div style={{ paddingBottom: 12 }}>{children}</div>
    </details>
  )
}

/* ------------------------------------------------------------------ */
/* Divider                                                             */
/* ------------------------------------------------------------------ */

export function Divider({ spacing = 0 }: { spacing?: number }) {
  return <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: `${spacing}px 0` }} />
}
