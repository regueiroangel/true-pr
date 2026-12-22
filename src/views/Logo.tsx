/**
 * The mark: one disc, two gyms. The whole inner disc is the record you can beat where you train now;
 * the half ring around it is the part that belonged to another machine. Same geometry as public/icon.svg.
 */
export const MARK_RING = 'M32 5A27 27 0 0 0 32 59V50.2A18.2 18.2 0 0 1 32 13.8Z';

export function Mark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="4 4 44 56" width={(size * 44) / 56} height={size} className={className} aria-hidden="true" fill="currentColor">
      <path d={MARK_RING} />
      <path fillRule="evenodd" d="M32 17.2A14.8 14.8 0 0 0 32 46.8A14.8 14.8 0 0 0 32 17.2ZM32 27.4A4.6 4.6 0 0 1 32 36.6A4.6 4.6 0 0 1 32 27.4Z" />
    </svg>
  );
}
