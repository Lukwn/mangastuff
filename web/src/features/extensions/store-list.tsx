import { useState } from 'react';
import type { ExtensionStoreItemFragment } from '../../graphql/generated/graphql';
import { useAddExtensionStore, useRemoveExtensionStore } from './extension-queries';

/** Extension repositories ("extension stores"): list, add by index URL, remove. */
export function StoreList({ stores }: { stores: readonly ExtensionStoreItemFragment[] }) {
  const add = useAddExtensionStore();
  const [url, setUrl] = useState('');

  return (
    <div className="space-y-3">
      {stores.length > 0 && (
        <ul className="divide-y divide-neutral-900 rounded-lg border border-neutral-900">
          {stores.map((store) => (
            <StoreRow key={store.indexUrl} store={store} />
          ))}
        </ul>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const indexUrl = url.trim();
          if (indexUrl) add.mutate(indexUrl, { onSuccess: () => setUrl('') });
        }}
        className="flex gap-2"
      >
        <input
          type="url"
          required
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="URL del índice (…/index.min.json o …/index.pb)"
          aria-label="URL del repositorio"
          className="min-w-0 flex-1 rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm placeholder:text-neutral-600 focus:border-neutral-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={add.isPending}
          className="shrink-0 rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white disabled:opacity-60"
        >
          {add.isPending ? 'Añadiendo…' : 'Añadir'}
        </button>
      </form>
      {add.isError && (
        <p role="alert" className="text-sm text-red-400">
          No se pudo añadir el repositorio: {add.error.message}
        </p>
      )}
    </div>
  );
}

function StoreRow({ store }: { store: ExtensionStoreItemFragment }) {
  const remove = useRemoveExtensionStore();
  const [confirming, setConfirming] = useState(false);

  return (
    <li data-testid="store-row" className="flex items-center gap-3 px-3 py-2.5">
      <span className="shrink-0 rounded border border-neutral-700 px-1.5 text-xs text-neutral-300">{store.badgeLabel}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-neutral-100">
          {store.contactWebsite ? (
            <a href={store.contactWebsite} target="_blank" rel="noopener noreferrer" className="hover:underline">
              {store.name}
            </a>
          ) : (
            store.name
          )}
          {store.isLegacy && <span className="ml-2 text-xs font-normal text-neutral-500">(formato antiguo)</span>}
        </p>
        <p className="truncate text-xs text-neutral-500" title={store.indexUrl}>
          {store.indexUrl}
        </p>
        {remove.isError && (
          <p role="alert" className="text-xs text-red-400">
            Error: {remove.error.message}
          </p>
        )}
      </div>
      {confirming ? (
        <div className="flex shrink-0 items-center gap-1.5 text-sm">
          <span className="text-neutral-400">¿Quitar?</span>
          <button
            type="button"
            disabled={remove.isPending}
            onClick={() => remove.mutate(store.indexUrl, { onSettled: () => setConfirming(false) })}
            className="rounded-md bg-red-900/60 px-3 py-1.5 text-red-100 hover:bg-red-800"
          >
            Sí
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="rounded-md border border-neutral-800 px-3 py-1.5 text-neutral-300 hover:text-white"
          >
            No
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          aria-label={`Quitar ${store.name}`}
          className="shrink-0 rounded-md border border-neutral-800 px-3 py-1.5 text-sm text-neutral-300 hover:text-white"
        >
          Quitar
        </button>
      )}
    </li>
  );
}
