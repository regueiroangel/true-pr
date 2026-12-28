import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

export interface Route {
  path: string[];
  query: URLSearchParams;
}

/** A hand-edited address such as #/exercise/% must not break the page. */
function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function parse(): Route {
  const h = window.location.hash.replace(/^#/, '') || '/';
  const [p, q] = h.split('?');
  return { path: p.split('/').filter(Boolean).map(decode), query: new URLSearchParams(q ?? '') };
}

let current = parse();
let artOnMove: string | null = current.path[0] === 'exercise' ? (current.path[1] ?? null) : null;
const listeners = new Set<() => void>();

/** Exercise whose disc travels between the wall and its own page. Only one element per page may carry the name. */
export function artName(templateId: string): string | undefined {
  return artOnMove === templateId ? 'art' : undefined;
}
export function setArt(templateId: string): void {
  artOnMove = templateId;
}

window.addEventListener('hashchange', () => {
  const next = parse();
  const update = () => {
    current = next;
    listeners.forEach((l) => l());
  };
  const changesPage = next.path.join('/') !== current.path.join('/');
  if (!changesPage || !document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return update();
  const move = document.startViewTransition(() => {
    flushSync(update);
    window.scrollTo(0, 0);
  });
  // The browser may skip the animation (hidden tab, quick navigation); the page still changes.
  move.ready.catch(() => undefined);
});

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export function go(path: string): void {
  window.location.hash = path;
}

export function href(...parts: string[]): string {
  return `#/${parts.map(encodeURIComponent).join('/')}`;
}
