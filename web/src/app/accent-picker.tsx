import { Icon } from '../components/icon';
import { useAccentStore } from '../lib/accent';
import { ACCENTS, accentIcon } from '../lib/accents';

/** The logo and, next to it, the accents as a printer's colour bar. */
export function AccentPicker() {
  const accent = useAccentStore((state) => state.accent);
  const setAccent = useAccentStore((state) => state.setAccent);

  return (
    <div className="mb-5 flex items-end gap-2">
      <img src={accentIcon(accent)} alt="" className="size-11 shrink-0" />
      <fieldset className="flex flex-1 items-end">
        <legend className="sr-only">Color</legend>
        {ACCENTS.map(({ id, name, color }) => (
          <label key={id} title={name} className="relative max-w-11 min-w-8 flex-1 cursor-pointer">
            <input
              type="radio"
              name="accent"
              value={id}
              checked={id === accent}
              onChange={() => setAccent(id)}
              aria-label={name}
              className="peer sr-only"
            />
            {/* The chosen one stands out of the bar and is ticked: not told by colour alone. */}
            <span
              style={{ backgroundColor: color }}
              className="flex h-9 items-center justify-center text-ground peer-checked:h-11 peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-4 peer-focus-visible:outline-ground"
            >
              {id === accent && <Icon name="check" />}
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
