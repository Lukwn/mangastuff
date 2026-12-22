import { useState } from 'react';
import { Dialog } from '../../components/dialog';
import { Icon, type IconName } from '../../components/icon';
import { buttonClass, iconButtonClass } from '../../components/styles';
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

const TRI_STATE: Record<TriState, { icon: IconName | null; label: string; className: string }> = {
  IGNORE: { icon: null, label: '', className: 'border-edge' },
  INCLUDE: { icon: 'plus', label: 'Incluir', className: 'border-ok bg-ok text-ground' },
  EXCLUDE: { icon: 'close', label: 'Excluir', className: 'border-danger bg-danger text-ground' },
};

interface SourceFiltersDialogProps {
  filters: readonly SourceFilter[];
  initialChanges: readonly FilterChangeInput[];
  onApply: (changes: FilterChangeInput[]) => void;
  onClose: () => void;
}

/** The filters a source extension declares, whatever they are. */
export function SourceFiltersDialog({
  filters,
  initialChanges,
  onApply,
  onClose,
}: SourceFiltersDialogProps) {
  const [draft, setDraft] = useState<FilterDraftState>(() => hydrateStateFromChanges(filters, initialChanges));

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
    <Dialog
      title="Filtros de la fuente"
      width="32rem"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={() => setDraft(createInitialFilterState(filters))}
            className={buttonClass('ghost', 'md', '-ml-3 mr-auto px-3')}
          >
            Restablecer
          </button>
          <button type="button" onClick={onClose} className={buttonClass('ghost', 'md', 'px-3')}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onApply(buildFilterChanges(filters, draft))}
            className={buttonClass('primary')}
          >
            Aplicar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {filters.map((filter, position) => {
          if (filter.__typename === 'GroupFilter') {
            const activeCount = countGroupChanges(position, filter.filters);
            return (
              <details
                key={`${position}-${filter.name}`}
                open={activeCount > 0}
                className="group/fold rounded-xl bg-raised/60"
              >
                <summary className="flex min-h-12 list-none items-center gap-2.5 rounded-xl px-4 text-sm font-semibold select-none">
                  <span className="flex-1">{filter.name}</span>
                  {activeCount > 0 && (
                    <span className="rounded-full bg-accent px-2 text-xs font-bold text-white tabular-nums">
                      {activeCount}
                    </span>
                  )}
                  <Icon name="down" className="size-4.5 text-faint transition-transform duration-200 group-open/fold:rotate-180" />
                </summary>
                <div className="space-y-1 px-2.5 pb-3">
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
    </Dialog>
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
      return <p className="pt-2 text-sm font-bold">{filter.name}</p>;
    case 'SeparatorFilter':
      return <hr className="border-line" />;
    case 'CheckBoxFilter':
      return (
        <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-1.5 text-sm hover:bg-hover/60">
          <input
            type="checkbox"
            checked={typeof value === 'boolean' ? value : filter.defaultBool}
            onChange={(event) => onChange(event.target.checked)}
            className="checkbox"
          />
          <span className="font-medium">{filter.name}</span>
        </label>
      );
    case 'TriStateFilter': {
      const state: TriState =
        value === 'INCLUDE' || value === 'EXCLUDE' || value === 'IGNORE' ? value : filter.defaultTriState;
      const look = TRI_STATE[state];
      return (
        <button
          type="button"
          onClick={() => onChange(nextTriState(state))}
          className="flex min-h-10 w-full items-center gap-3 rounded-lg px-1.5 text-left text-sm hover:bg-hover/60"
        >
          <span
            aria-hidden="true"
            className={`flex size-5 shrink-0 items-center justify-center rounded-md border-[1.5px] ${look.className}`}
          >
            {look.icon && <Icon name={look.icon} className="size-3.5" />}
          </span>
          <span className="flex-1 font-medium">{filter.name}</span>
          <span className="text-xs text-muted">{look.label}</span>
        </button>
      );
    }
    case 'SelectFilter':
      return (
        <label className="block space-y-1.5 px-1.5">
          <span className="text-[0.8125rem] font-medium text-muted">{filter.name}</span>
          <select
            value={typeof value === 'number' ? value : filter.defaultSelect}
            onChange={(event) => onChange(Number(event.target.value))}
            className="field select"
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
        <div className="space-y-1.5 px-1.5">
          <span className="block text-[0.8125rem] font-medium text-muted">{filter.name}</span>
          <div className="flex items-center gap-1.5">
            <select
              value={current.index}
              onChange={(event) => onChange({ index: Number(event.target.value), ascending: current.ascending })}
              className="field select"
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
              className={iconButtonClass('secondary')}
            >
              <Icon name={current.ascending ? 'arrowUp' : 'arrowDown'} className="size-4.5" />
            </button>
          </div>
        </div>
      );
    }
    case 'TextFilter':
      return (
        <label className="block space-y-1.5 px-1.5">
          <span className="text-[0.8125rem] font-medium text-muted">{filter.name}</span>
          <input
            type="text"
            value={typeof value === 'string' ? value : filter.defaultText}
            onChange={(event) => onChange(event.target.value)}
            className="field"
          />
        </label>
      );
  }
}
