/** Icons of the navigation on phones, drawn on a 24-unit grid with the same solid shapes as the discs. */
const PATHS: Record<string, React.ReactNode> = {
  records: <path fillRule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z" />,
  next: <path d="M12 2 22 13h-6v4H8v-4H2ZM8 19h8v3H8Z" />,
  gyms: <path fillRule="evenodd" d="M12 1a8 8 0 0 0-8 8c0 5.5 8 14 8 14s8-8.5 8-14a8 8 0 0 0-8-8Zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z" />,
  compare: <path d="M11 2a10 10 0 0 0 0 20ZM13 6.5a5.5 5.5 0 0 1 0 11Z" />,
  settings: <path d="M2 5h9V2.5h4V5h7v3h-7v2.5h-4V8H2ZM2 16h3v-2.5h4V16h13v3H9v2.5H5V19H2Z" />,
};

export function NavIcon({ name }: { name: string }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor">
      {PATHS[name]}
    </svg>
  );
}
