import { queryOptions, useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  AddExtensionStoreDocument,
  type ExtensionItemFragment,
  ExtensionStoresDocument,
  ExtensionsDocument,
  FetchExtensionsDocument,
  RemoveExtensionStoreDocument,
  UpdateExtensionDocument,
  type UpdateExtensionPatchInput,
  UpdateExtensionsDocument,
} from '../../graphql/generated/graphql';
import { execute } from '../../lib/graphql-client';
import { queryKeys } from '../../lib/query-keys';

/** Every extension Suwayomi knows (installed + store indexes), from its DB. */
export const extensionsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.extensions,
    queryFn: async ({ signal }) => (await execute(ExtensionsDocument, undefined, { signal })).extensions.nodes,
  });

export const extensionStoresQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.extensionStores,
    queryFn: async ({ signal }) => (await execute(ExtensionStoresDocument, undefined, { signal })).extensionStores.nodes,
  });

const byName = (a: ExtensionItemFragment, b: ExtensionItemFragment) => a.name.localeCompare(b.name);

const fetchExtensionsKey = ['fetchExtensions'] as const;

/** Re-downloads every store index (`fetchExtensions`) and caches the result. */
export function useFetchExtensions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: fetchExtensionsKey,
    mutationFn: () => execute(FetchExtensionsDocument),
    onSuccess: ({ fetchExtensions }) => {
      if (!fetchExtensions) return;
      queryClient.setQueryData(queryKeys.extensions, [...fetchExtensions.extensions].sort(byName));
      queryClient.setQueryData(
        queryKeys.extensionStores,
        [...fetchExtensions.extensionStores].sort((a, b) => a.name.localeCompare(b.name)),
      );
    },
  });
}

/** Store indexes are refreshed at most this often on their own (manual refresh aside). */
const AUTO_FETCH_EVERY_MS = 60 * 60_000;
let lastAutoFetchAt = 0;

/** Refreshes the store indexes when the page opens, at most once an hour per app session. */
export function useAutoFetchExtensions(enabled: boolean, fetch: () => void) {
  useEffect(() => {
    if (!enabled || Date.now() - lastAutoFetchAt < AUTO_FETCH_EVERY_MS) return;
    lastAutoFetchAt = Date.now();
    fetch();
  }, [enabled, fetch]);
}

export type ExtensionAction = keyof UpdateExtensionPatchInput;

const extensionMutationKey = (pkgName: string) => ['updateExtension', pkgName] as const;

/** After (un)installing, Explorar's source list and the extension list change. */
function useAfterExtensionChange() {
  const queryClient = useQueryClient();
  return (changed: readonly ExtensionItemFragment[]) => {
    const byPkg = new Map(changed.map((extension) => [extension.pkgName, extension]));
    queryClient.setQueryData<ExtensionItemFragment[]>(queryKeys.extensions, (list) =>
      list?.map((extension) => byPkg.get(extension.pkgName) ?? extension),
    );
    void queryClient.invalidateQueries({ queryKey: queryKeys.sources });
  };
}

/** Install / update / uninstall one extension (downloads the APK on the server). */
export function useUpdateExtension(pkgName: string) {
  const afterChange = useAfterExtensionChange();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: extensionMutationKey(pkgName),
    mutationFn: (action: ExtensionAction) => execute(UpdateExtensionDocument, { pkgName, patch: { [action]: true } }),
    onSuccess: ({ updateExtension }, action) => {
      if (updateExtension?.extension) afterChange([updateExtension.extension]);
      // An obsolete extension disappears once uninstalled: reload the list.
      if (action === 'uninstall') void queryClient.invalidateQueries({ queryKey: queryKeys.extensions });
    },
  });
}

/** True while this extension is being changed (also from "update all"). */
export function useIsExtensionBusy(pkgName: string) {
  const own = useIsMutating({ mutationKey: extensionMutationKey(pkgName) });
  const bulk = useIsMutating({
    mutationKey: ['updateExtensions'],
    predicate: (mutation) => {
      const pkgNames: unknown = mutation.state.variables;
      return Array.isArray(pkgNames) && pkgNames.includes(pkgName);
    },
  });
  return own + bulk > 0;
}

/** Updates several extensions in one request ("Actualizar todas"). */
export function useUpdateExtensions() {
  const afterChange = useAfterExtensionChange();
  return useMutation({
    mutationKey: ['updateExtensions'],
    mutationFn: (pkgNames: string[]) => execute(UpdateExtensionsDocument, { pkgNames, patch: { update: true } }),
    onSuccess: ({ updateExtensions }) => {
      if (updateExtensions) afterChange(updateExtensions.extensions);
    },
  });
}

/**
 * Adding or removing a store only edits the store list: Suwayomi rebuilds the extension
 * list (and flags obsolete ones) on the next `fetchExtensions`, so run it right away.
 */
function useAfterStoreChange() {
  const queryClient = useQueryClient();
  const { mutate: fetchRemote } = useFetchExtensions();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.extensionStores });
    fetchRemote();
  };
}

export function useAddExtensionStore() {
  const afterChange = useAfterStoreChange();
  return useMutation({
    mutationFn: (indexUrl: string) => execute(AddExtensionStoreDocument, { indexUrl }),
    onSuccess: afterChange,
  });
}

export function useRemoveExtensionStore() {
  const afterChange = useAfterStoreChange();
  return useMutation({
    mutationFn: (indexUrl: string) => execute(RemoveExtensionStoreDocument, { indexUrl }),
    onSuccess: afterChange,
  });
}

/** True while any store index refresh is running (page button or after a store change). */
export const useIsFetchingExtensions = () => useIsMutating({ mutationKey: fetchExtensionsKey }) > 0;
