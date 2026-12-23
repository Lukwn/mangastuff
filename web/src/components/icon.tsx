import type { ReactNode } from 'react';

const PATHS = {
  home: <path d="M3.5 10.5 12 3.5l8.5 7M5.5 9v10.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9M9.5 20.5v-6h5v6" />,
  library: <path d="M4 4h4v16H4zM8 6h4v14H8zM13.2 6.6l3.7-1 3.9 14-3.8 1z" />,
  compass: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.3-4.3" />
    </>
  ),
  puzzle: (
    <path d="M9.5 5.5a2 2 0 1 1 4 0V7h4a1 1 0 0 1 1 1v3.5H17a2 2 0 1 0 0 4h1.5V19a1 1 0 0 1-1 1H14v-1.5a2 2 0 1 0-4 0V20H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h3.5z" />
  ),
  download: <path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14" />,
  history: <path d="M4.5 5v4h4M4.9 14.5A7.8 7.8 0 1 0 5 9M12 8v4.3l2.8 1.7" />,
  tracking: <path d="M4 6.5 5.5 8 8 5M4 12.8l1.5 1.5L8 11.3M4 19l1.5 1.5L8 17.5M12 6.5h8M12 12.7h8M12 19h8" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.8 20a7.3 7.3 0 0 1 14.4 0" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h10" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r="0.8" />
      <circle cx="12" cy="12" r="0.8" />
      <circle cx="18.5" cy="12" r="0.8" />
    </>
  ),
  left: <path d="m14.5 6-6 6 6 6" />,
  right: <path d="m9.5 6 6 6-6 6" />,
  down: <path d="m6 9.5 6 6 6-6" />,
  back: <path d="M19.5 12h-15m6-6-6 6 6 6" />,
  arrowUp: <path d="M12 19.5v-15m-6 6 6-6 6 6" />,
  arrowDown: <path d="M12 4.5v15m-6-6 6 6 6-6" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  star: <path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z" />,
  bookmark: <path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z" />,
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  pause: <path d="M8 5.5v13M16 5.5v13" />,
  refresh: <path d="M19.5 5v4.5H15M4.5 19v-4.5H9M5.6 9A7.2 7.2 0 0 1 18 7.2l1.5 2.3M18.4 15A7.2 7.2 0 0 1 6 16.8l-1.5-2.3" />,
  tune: (
    <>
      <path d="M4 7.5h8M18 7.5h2M4 16.5h2M12 16.5h8" />
      <circle cx="15" cy="7.5" r="2.5" />
      <circle cx="9" cy="16.5" r="2.5" />
    </>
  ),
  folder: <path d="M4 18V6.5a1 1 0 0 1 1-1h4.5l2 2.5H19a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />,
  external: <path d="M13.5 5H19v5.5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" />,
  trash: <path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12a1 1 0 0 0 1 1h6.4a1 1 0 0 0 1-1L17 7M10.3 11v5M13.7 11v5" />,
  pencil: <path d="m5 19 .8-3.8L16 5l3 3L8.8 18.2zM14 7l3 3" />,
  eyeOff: (
    <path d="M4 4l16 16M9.5 5.6A9 9 0 0 1 12 5.2c5 0 8 4.3 9 6.8a13 13 0 0 1-2.6 3.7M6.3 7.3A13.3 13.3 0 0 0 3 12c1 2.5 4 6.8 9 6.8 1.7 0 3.2-.5 4.5-1.20M10 10a2.9 2.9 0 0 0 4 4" />
  ),
  swap: <path d="M4.5 8.50h14m-4-4 4 4-4 4M19.5 15.50h-14m4-4-4 4 4 4" />,
  alert: <path d="M12 4.5 3.5 19.50h17zM12 10.50v4M12 17v.01" />,
  book: <path d="M12 7C10 5.5 7 5 3.5 5v13c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2V5C17 5 14 5.5 12 7zm0 0v13" />,
  logout: <path d="M14 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8M10.5 12h9.50m-3.5-3.50L20 12l-3.5 3.5" />,
  cut: <path d="M7 2.5V17h14.5M2.5 7H17v14.5" />,
  filter: <path d="M4 6.50h16M7 12h10M10 17.50h4" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

/** Line icon that takes the size and colour of its text unless told otherwise. */
export function Icon({
  name,
  className = 'size-5',
  filled = false,
}: {
  name: IconName;
  className?: string;
  filled?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {PATHS[name]}
    </svg>
  );
}
