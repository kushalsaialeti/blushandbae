import Image from '@/components/ui/Image';
import Link from 'next/link';
import { Placeholder, type PlaceholderTone } from '@/components/brand/Placeholder';
import { cn } from '@/lib/cn';

export interface NicheTileProps {
  href: string;
  label: string;
  /** "n pieces" line; hidden when null. */
  count?: number | null;
  image?: string | null;
  tone?: PlaceholderTone;
  /** Smaller label for the mobile 3-up grid. */
  compact?: boolean;
  className?: string;
}

/** Store-arch category tile (3:4, 999px top radius); lifts 6 px with a soft rose shadow. */
export function NicheTile({
  href,
  label,
  count,
  image,
  tone = 'blush',
  compact = false,
  className,
}: NicheTileProps) {
  return (
    <Link href={href} className={cn('niche', className)}>
      <span className="arch block">
        {image ? (
          <Image src={image} alt="" fill sizes="(min-width: 1024px) 14vw, 33vw" className="img" />
        ) : (
          <Placeholder tone={tone} />
        )}
      </span>
      <span className={cn('label block', compact && 'mt-2 text-[13px]')}>{label}</span>
      {count !== null && count !== undefined ? (
        <span className="sub block">
          {count} {count === 1 ? 'piece' : 'pieces'}
        </span>
      ) : null}
    </Link>
  );
}
