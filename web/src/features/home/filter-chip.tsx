export function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`shrink-0 rounded-full border px-3 py-1 text-xs whitespace-nowrap transition-colors ${
        active
          ? 'border-neutral-200 bg-neutral-100 font-medium text-black'
          : 'border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}
