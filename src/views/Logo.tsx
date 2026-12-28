import { MARK_HOLE, MARK_RING } from '../lib/mark';

export function Mark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="4 4 44 56" width={(size * 44) / 56} height={size} className={className} aria-hidden="true" fill="currentColor">
      <path d={MARK_RING} />
      <path fillRule="evenodd" d={MARK_HOLE} />
    </svg>
  );
}
