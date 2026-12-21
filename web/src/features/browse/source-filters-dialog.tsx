import { useEffect, useRef, useState } from 'react';
import type {
  FilterChangeInput,
  FilterLeafFieldsFragment,
  SortSelectionInput,
  TriState,
} from '../../graphql/generated/graphql';
import type { SourceFilter } from './browse-queries';
import {
  type FilterDraftState,
  type FilterLeafValue,
  buildFilterChanges,
  createInitialFilterState,
  filterKey,
  hydrateStateFromChanges,
  leafFilterChange,
} from './source-filter-utils';

function nextTriState(current: TriState): TriState {
  if (current === 'IGNORE') return 'INCLUDE';
  if (current === 'INCLUDE') return 'EXCLUDE';
  return 'IGNORE';
}

function triStateBadge(state: TriState): { symbol: string; classes: string } {
  if (state === 'INCLUDE') {
    return { symbol: '+', classes: 'border-emerald-700 bg-emerald-950/70 text-emerald-300' };
  }
  if (state === 'EXCLUDE') {
    return { symbol: '−', classes: 'border-red-800 bg-red-950/70 text-red-300' };
  }
  return { symbol: '·', classes: 'border-neutral-800 bg-black text-neutral-600' };
}

interface SourceFiltersDialogProps {
  open: boolean;
  filters: readonly SourceFilter[];
  initialChanges: readonly FilterChangeInput[];
  onApply: (changes: FilterChangeInput[]) => void;
  onClose: () => void;
}

/**
 * Native <dialog> (bottom sheet on mobile, centered modal on desktop) rendering
 * the dynamic filter schema declared by a Suwayomi source extension.
 */
export function SourceFiltersDialog({
  open,
  filters,
  initialChanges,
  onApply,
  onClose,
}: SourceFiltersDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<FilterDraftState>(() => hydrateStateFromChanges(filters, initialChanges));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const setLeaf = (key: string, value: FilterLeafValue) => {
    setDraft((prev) => ({ values: { ...prev.values, [key]: value } }));
  };

  const countGroupChanges = (groupPosition: number, children: readonly FilterLeafFieldsFragment[]) =>
    children.reduce((count, child, childPosition) => {
      return (
        count + (leafFilterChange(child, childPosition, draft.values[filterKey(groupPosition, childPosition)]) ? 1 : 0)
      );
    }, 0);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      aria-labelledby="source-filters-title"
      className="m-0 mt-auto w-full max-w-none overflow-hidden rounded-t-2xl rounded-b-none border border-x-0 border-b-0 border-neutral-800 bg-neutral-950 p-0 pb-[env(safe-area-inset-bottom)] text-neutral-100 backdrop:bg-black/75 sm:m-auto sm:w-[min(30rem,calc(100vw-2rem))] sm:rounded-xl sm:border sm:pb-0"
    >
      <div className="flex max-h-[82dvh] flex-col">
        <div className="flex items-center justify-between border-b border-neutral-900 px-5 py-3.5">
          <h2 id="source-filters-title" className="text-lg font-semibold">
            Filtros de la fuente
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex size-9 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-900 hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {filters.map((filter, position) => {
            if (filter.__typename === 'GroupFilter') {
              const activeCount = countGroupChanges(position, filter.filters);
              return (
                <details
                  key={`${position}-${filter.name}`}
                  open={activeCount > 0}
                  className="group rounded-lg border border-neutral-900"
                >
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium select-none">
                    <span aria-hidden="true" className="text-neutral-500 transition-transform group-open:rotate-90">
                      ›
                    </span>
                    <span className="flex-1">{filter.name}</span>
                    {activeCount > 0 && (
                      <span className="rounded-full bg-neutral-100 px-1.5 text-[11px] font-semibold text-black tabular-nums">
                        {activeCount}
                      </span>
                    )}
                  </summary>
                  <div className="space-y-2 border-t border-neutral-900 px-3 py-2.5">
                    {filter.filters.map((child, childPosition) => (
                      <LeafFilterControl
                        key={`${position}:${childPosition}`}
                        filter={child}
                        value={draft.values[filterKey(position, childPosition)]}
                        onChange={(value) => setLeaf(filterKey(position, childPosition), value)}
                      />
                    ))}
                  </div>
                </details>
              );
            }

            return (
              <LeafFilterControl
                key={`${position}-${filter.name}`}
                filter={filter}
                value={draft.values[filterKey(position)]}
                onChange={(value) => setLeaf(filterKey(position), value)}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-2 border-t border-neutral-900 px-5 py-3">
          <button
            type="button"
            onClick={() => setDraft(createInitialFilterState(filters))}
            className="mr-auto rounded-md px-3 py-2 text-sm text-neutral-400 hover:bg-neutral-900 hover:text-white"
          >
            Restablecer
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-2 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onApply(buildFilterChanges(filters, draft))}
            className="rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white"
          >
            Aplicar
          </button>
        </div>
      </div>
    </dialog>
  );
}

function LeafFilterControl({
  filter,
  value,
  onChange,
}: {
  filter: FilterLeafFieldsFragment;
  value: FilterLeafValue | undefined;
  onChange: (value: FilterLeafValue) => void;
}) {
  switch (filter.__typename) {
    case 'GroupFilter':
      return null;
    case 'HeaderFilter':
      return <p className="pt-2 text-xs font-medium tracking-wide text-neutral-500 uppercase">{filter.name}</p>;
    case 'SeparatorFilter':
      return <hr className="border-neutral-900" />;
    case 'CheckBoxFilter':
      return (
        <label className="flex cursor-pointer items-center gap-3 rounded-md px-1 py-1.5 text-sm hover:bg-neutral-900/60">
          <input
            type="checkbox"
            checked={typeof value === 'boolean' ? value : filter.defaultBool}
            onChange={(event) => onChange(event.target.checked)}
            className="size-4 accent-neutral-200"
          />
          <span className="text-neutral-200">{filter.name}</span>
        </label>
      );
    case 'TriStateFilter': {
      const state: TriState =
        value === 'INCLUDE' || value === 'EXCLUDE' || value === 'IGNORE' ? value : filter.defaultTriState;
      const badge = triStateBadge(state);
      return (
        <button
          type="button"
          onClick={() => onChange(nextTriState(state))}
          className="flex w-full items-center gap-3 rounded-md px-1 py-1.5 text-left text-sm hover:bg-neutral-900/60"
        >
          <span
            aria-hidden="true"
            className={`flex size-5 shrink-0 items-center justify-center rounded border text-xs font-bold ${badge.classes}`}
          >
            {badge.symbol}
          </span>
          <span className="flex-1 text-neutral-200">{filter.name}</span>
          <span className="text-xs text-neutral-500">
            {state === 'INCLUDE' ? 'Incluir' : state === 'EXCLUDE' ? 'Excluir' : ''}
          </span>
        </button>
      );
    }
    case 'SelectFilter':
      return (
        <label className="block space-y-1">
          <span className="text-xs text-neutral-400">{filter.name}</span>
          <select
            value={typeof value === 'number' ? value : filter.defaultSelect}
            onChange={(event) => onChange(Number(event.target.value))}
            className="w-full rounded-md border border-neutral-800 bg-black px-2.5 py-2 text-sm text-neutral-100"
          >
            {filter.values.map((option, index) => (
              <option key={`${index}-${option}`} value={index}>
                {option}
              </option>
            ))}
          </select>
        </label>
      );
    case 'SortFilter': {
      const current: SortSelectionInput =
        typeof value === 'object' && value !== null && 'index' in value
          ? value
          : filter.defaultSort
            ? { index: filter.defaultSort.index, ascending: filter.defaultSort.ascending }
            : { index: 0, ascending: false };
      return (
        <div className="space-y-1">
          <span className="block text-xs text-neutral-400">{filter.name}</span>
          <div className="flex items-center gap-1.5">
            <select
              value={current.index}
              onChange={(event) => onChange({ index: Number(event.target.value), ascending: current.ascending })}
              className="min-w-0 flex-1 rounded-md border border-neutral-800 bg-black px-2.5 py-2 text-sm text-neutral-100"
            >
              {filter.values.map((option, index) => (
                <option key={`${index}-${option}`} value={index}>
                  {option}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onChange({ index: current.index, ascending: !current.ascending })}
              aria-label={current.ascending ? 'Orden ascendente' : 'Orden descendente'}
              title={current.ascending ? 'Ascendente' : 'Descendente'}
              className="shrink-0 rounded-md border border-neutral-800 px-3 py-2 text-sm text-neutral-300 hover:text-white"
            >
              {current.ascending ? '↑' : '↓'}
            </button>
          </div>
        </div>
      );
    }
    case 'TextFilter':
      return (
        <label className="block space-y-1">
          <span className="text-xs text-neutral-400">{filter.name}</span>
          <input
            type="text"
            value={typeof value === 'string' ? value : filter.defaultText}
            onChange={(event) => onChange(event.target.value)}
            className="w-full rounded-md border border-neutral-800 bg-black px-2.5 py-2 text-sm text-neutral-100 focus:border-neutral-500 focus:outline-none"
          />
        </label>
      );
  }
}
