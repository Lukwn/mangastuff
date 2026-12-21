import { useState } from 'react';

/** Extension icon (the local source has none: falls back to the initial). */
export function SourceIcon({ name, iconUrl, size = 'size-10' }: { name: string; iconUrl: string; size?: string }) {
  const [failed, setFailed] = useState(false);
  return failed || !iconUrl ? (
    <span
      aria-hidden="true"
      className={`${size} flex shrink-0 items-center justify-center rounded-lg bg-neutral-800 text-sm font-semibold text-neutral-300`}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  ) : (
    <img
      src={iconUrl}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${size} shrink-0 rounded-lg bg-neutral-900 object-cover`}
    />
  );
}
