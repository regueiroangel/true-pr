/** Tilts the light on every disc inside `el` with the pointer, like turning a record under a lamp. */
export function followLight(el: HTMLElement | null): (() => void) | undefined {
  if (!el || !window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return;
  let frame = 0;
  const onMove = (e: PointerEvent) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const b = el.getBoundingClientRect();
      const turn = ((e.clientX - b.left) / b.width - 0.5) * 90 + ((e.clientY - b.top) / b.height - 0.5) * 30;
      el.style.setProperty('--light', `${(38 + turn).toFixed(1)}deg`);
    });
  };
  el.addEventListener('pointermove', onMove);
  return () => {
    cancelAnimationFrame(frame);
    el.removeEventListener('pointermove', onMove);
  };
}
