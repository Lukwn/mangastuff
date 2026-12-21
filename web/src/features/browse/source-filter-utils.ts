import type {
  FilterChangeInput,
  FilterLeafFieldsFragment,
  SortSelectionInput,
  TriState,
} from '../../graphql/generated/graphql';
import type { SourceFilter } from './browse-queries';

export type FilterLeafValue = boolean | number | string | TriState | SortSelectionInput;

export interface FilterDraftState {
  values: Record<string, FilterLeafValue>;
}

export const filterKey = (position: number, childPosition?: number) =>
  childPosition === undefined ? String(position) : `${position}:${childPosition}`;

export function hasInteractiveFilters(filters: readonly SourceFilter[]): boolean {
  return filters.some((filter) => {
    if (filter.__typename === 'GroupFilter') {
      return filter.filters.some(
        (child) =>
          child.__typename !== 'GroupFilter' &&
          child.__typename !== 'HeaderFilter' &&
          child.__typename !== 'SeparatorFilter',
      );
    }
    return filter.__typename !== 'HeaderFilter' && filter.__typename !== 'SeparatorFilter';
  });
}

function defaultLeafValue(filter: FilterLeafFieldsFragment): FilterLeafValue | null {
  switch (filter.__typename) {
    case 'CheckBoxFilter':
      return filter.defaultBool;
    case 'SelectFilter':
      return filter.defaultSelect;
    case 'SortFilter':
      return filter.defaultSort
        ? { index: filter.defaultSort.index, ascending: filter.defaultSort.ascending }
        : { index: 0, ascending: false };
    case 'TextFilter':
      return filter.defaultText;
    case 'TriStateFilter':
      return filter.defaultTriState;
    case 'GroupFilter':
    case 'HeaderFilter':
    case 'SeparatorFilter':
      return null;
  }
}

export function createInitialFilterState(filters: readonly SourceFilter[]): FilterDraftState {
  const values: Record<string, FilterLeafValue> = {};
  filters.forEach((filter, position) => {
    if (filter.__typename === 'GroupFilter') {
      filter.filters.forEach((child, childPosition) => {
        const value = defaultLeafValue(child);
        if (value !== null) values[filterKey(position, childPosition)] = value;
      });
    } else {
      const value = defaultLeafValue(filter);
      if (value !== null) values[filterKey(position)] = value;
    }
  });
  return { values };
}

export function hydrateStateFromChanges(
  filters: readonly SourceFilter[],
  changes: readonly FilterChangeInput[],
): FilterDraftState {
  const state = createInitialFilterState(filters);
  const applyLeaf = (leaf: FilterChangeInput, parentPosition?: number) => {
    const key = filterKey(parentPosition ?? leaf.position, parentPosition === undefined ? undefined : leaf.position);
    if (leaf.checkBoxState !== null && leaf.checkBoxState !== undefined) state.values[key] = leaf.checkBoxState;
    if (leaf.selectState !== null && leaf.selectState !== undefined) state.values[key] = leaf.selectState;
    if (leaf.textState !== null && leaf.textState !== undefined) state.values[key] = leaf.textState;
    if (leaf.triState !== null && leaf.triState !== undefined) state.values[key] = leaf.triState;
    if (leaf.sortState) state.values[key] = { index: leaf.sortState.index, ascending: leaf.sortState.ascending };
  };
  for (const change of changes) {
    if (change.groupChange) {
      applyLeaf(change.groupChange, change.position);
    } else {
      applyLeaf(change);
    }
  }
  return state;
}

export function leafFilterChange(
  filter: FilterLeafFieldsFragment,
  position: number,
  current: FilterLeafValue | undefined,
): FilterChangeInput | null {
  if (current === undefined) return null;
  switch (filter.__typename) {
    case 'CheckBoxFilter':
      if (typeof current === 'boolean' && current !== filter.defaultBool) {
        return { position, checkBoxState: current };
      }
      return null;
    case 'SelectFilter':
      if (typeof current === 'number' && current !== filter.defaultSelect) {
        return { position, selectState: current };
      }
      return null;
    case 'TextFilter':
      if (typeof current === 'string' && current !== filter.defaultText) {
        return { position, textState: current };
      }
      return null;
    case 'TriStateFilter':
      if (
        (current === 'INCLUDE' || current === 'EXCLUDE' || current === 'IGNORE') &&
        current !== filter.defaultTriState
      ) {
        return { position, triState: current };
      }
      return null;
    case 'SortFilter': {
      if (typeof current !== 'object' || current === null || !('index' in current)) return null;
      const defaultIndex = filter.defaultSort?.index ?? 0;
      const defaultAsc = filter.defaultSort?.ascending ?? false;
      if (current.index !== defaultIndex || current.ascending !== defaultAsc) {
        return { position, sortState: { index: current.index, ascending: current.ascending } };
      }
      return null;
    }
    case 'GroupFilter':
    case 'HeaderFilter':
    case 'SeparatorFilter':
      return null;
  }
}

export function buildFilterChanges(filters: readonly SourceFilter[], state: FilterDraftState): FilterChangeInput[] {
  const changes: FilterChangeInput[] = [];
  filters.forEach((filter, position) => {
    if (filter.__typename === 'GroupFilter') {
      filter.filters.forEach((child, childPosition) => {
        const change = leafFilterChange(child, childPosition, state.values[filterKey(position, childPosition)]);
        if (change) {
          changes.push({ position, groupChange: change });
        }
      });
    } else {
      const change = leafFilterChange(filter, position, state.values[filterKey(position)]);
      if (change) changes.push(change);
    }
  });
  return changes;
}

export function countActiveFilters(changes: readonly FilterChangeInput[]): number {
  return changes.length;
}
