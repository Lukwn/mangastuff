import { describe, expect, it } from 'vitest';
import {
  buildTabs,
  hasCategoryName,
  type LibraryCategory,
  type LibraryManga,
  type LibraryView,
  normalizeForSearch,
  pageCover,
  selectMangas,
} from './library-utils';

function manga(id: number, title: string, extra: { categories?: number[]; unread?: number; lastReadAt?: string } = {}) {
  return {
    id,
    title,
    unreadCount: extra.unread ?? 0,
    categories: { nodes: (extra.categories ?? []).map((categoryId) => ({ id: categoryId })) },
    lastReadChapter: extra.lastReadAt ? { lastReadAt: extra.lastReadAt } : null,
  } as unknown as LibraryManga;
}

const category = (id: number, name: string, order: number) => ({ id, name, order }) as LibraryCategory;
const view = (overrides: Partial<LibraryView> = {}): LibraryView => ({
  categoryId: 0,
  search: '',
  unreadOnly: false,
  sortBy: 'title',
  descending: false,
  ...overrides,
});

describe('buildTabs', () => {
  const categories = [category(2, 'Leyendo', 2), category(0, 'Default', 0), category(1, 'Pendiente', 1)];

  it('orders categories, counts mangas and hides the empty default one', () => {
    const tabs = buildTabs(categories, [manga(1, 'A', { categories: [1, 2] }), manga(2, 'B', { categories: [2] })]);
    expect(tabs.map(({ id, count }) => [id, count])).toEqual([[1, 1], [2, 2]]);
  });

  it('shows the default category when it has mangas or is the only one', () => {
    expect(buildTabs(categories, [manga(1, 'A')]).map(({ id }) => id)).toContain(0);
    expect(buildTabs([category(0, 'Default', 0)], [])).toHaveLength(1);
  });
});

describe('selectMangas', () => {
  const mangas = [
    manga(1, 'Ángel', { unread: 2, lastReadAt: '900' }),
    manga(2, 'Berserk', { unread: 0, lastReadAt: '1000' }),
    manga(3, 'angelus', { unread: 5 }),
    manga(4, 'Otra', { categories: [7] }),
  ];
  const ids = (overrides?: Partial<LibraryView>) => selectMangas(mangas, view(overrides)).map(({ id }) => id);

  it('filters by category, text without accents and unread', () => {
    expect(ids()).toEqual([1, 3, 2]);
    expect(ids({ categoryId: 7 })).toEqual([4]);
    expect(ids({ search: ' ANGEL ' })).toEqual([1, 3]);
    expect(ids({ unreadOnly: true })).toEqual([1, 3]);
  });

  it('compares timestamps as numbers, not as text', () => {
    expect(ids({ sortBy: 'lastRead', descending: true })).toEqual([2, 1, 3]);
  });
});

describe('names', () => {
  it('ignores case and accents', () => {
    expect(normalizeForSearch('  Acción ')).toBe('accion');
    const categories = [category(1, 'Acción', 1)];
    expect(hasCategoryName(categories, 'ACCION')).toBe(true);
    expect(hasCategoryName(categories, 'accion', 1)).toBe(false);
    expect(hasCategoryName(categories, '  ')).toBe(false);
  });
});

describe('pageCover', () => {
  const covered = (id: number, extra: { lastReadAt?: string; inLibraryAt?: string; thumbnailUrl?: string | null } = {}) =>
    ({
      ...manga(id, `M${id}`, extra),
      meta: [],
      thumbnailUrl: extra.thumbnailUrl === undefined ? `/cover-${id}` : extra.thumbnailUrl,
      inLibraryAt: extra.inLibraryAt ?? '0',
    }) as LibraryManga;

  it('takes the manga read last that has a cover', () => {
    const mangas = [
      covered(1, { lastReadAt: '100', inLibraryAt: '900' }),
      covered(2, { lastReadAt: '200' }),
      covered(3, { lastReadAt: '300', thumbnailUrl: null }),
    ];
    expect(pageCover(mangas)).toBe('/cover-2');
  });

  it('takes the one added last when nothing has been read', () => {
    expect(pageCover([covered(1, { inLibraryAt: '100' }), covered(2, { inLibraryAt: '200' })])).toBe('/cover-2');
  });

  it('has none without covers', () => {
    expect(pageCover([])).toBeNull();
    expect(pageCover(undefined)).toBeNull();
    expect(pageCover([covered(1, { thumbnailUrl: null })])).toBeNull();
  });
});
