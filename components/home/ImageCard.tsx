import Image from 'next/image'
import Link from 'next/link'
import { Icon } from '@/components/ui'

/**
 * A card that leads with a photograph.
 *
 * The homepage used to be icons on white cards, which is how a database
 * looks. A picture of a Zimbabwean street does more to say what this site
 * is about than any amount of copy underneath it.
 *
 * The aspect ratio is fixed in CSS rather than measured after load, so
 * nothing jumps as the images arrive.
 */
export function ImageCard({
  href,
  src,
  alt,
  title,
  sub,
  cta,
  priority,
}: {
  href: string
  src: string
  alt: string
  title: string
  sub?: string
  cta?: string
  priority?: boolean
}) {
  return (
    <Link href={href} className="liz-icard">
      <span className="liz-icard__media">
        <Image
          src={src}
          alt={alt}
          fill
          sizes="(max-width: 900px) 60vw, 300px"
          loading={priority ? 'eager' : 'lazy'}
          priority={priority}
        />
      </span>
      <span className="liz-icard__body">
        <span className="liz-icard__title">{title}</span>
        {sub && <span className="liz-icard__sub">{sub}</span>}
        {cta && (
          <span className="liz-icard__go">
            {cta} <Icon name="arrow_forward" size={15} />
          </span>
        )}
      </span>
    </Link>
  )
}

/**
 * A city, with its name and monthly figure over the photograph.
 *
 * The cost sits on the image rather than under it because the two belong
 * together — the point of the card is "this place, this much".
 */
export function CityCard({
  href,
  src,
  alt,
  name,
  cost,
}: {
  href: string
  src: string
  alt: string
  name: string
  cost: string
}) {
  return (
    <Link href={href} className="liz-icard">
      <span className="liz-icard__media liz-citycard__media">
        <Image src={src} alt={alt} fill sizes="(max-width: 900px) 60vw, 300px" loading="lazy" />
        <span className="liz-citycard__overlay">
          <span className="liz-citycard__name">{name}</span>
          <span className="liz-citycard__cost num">{cost}</span>
        </span>
      </span>
    </Link>
  )
}
