import { useState } from 'react';
import { ConfirmButton } from '../../components/controls';
import { ErrorText } from '../../components/feedback';
import { Icon } from '../../components/icon';
import { buttonClass, iconButtonClass } from '../../components/styles';
import type { ExtensionStoreItemFragment } from '../../graphql/generated/graphql';
import { useAddExtensionStore, useRemoveExtensionStore } from './extension-queries';

/** Extension repositories ("extension stores"): list, add by index URL, remove. */
export function StoreList({ stores }: { stores: readonly ExtensionStoreItemFragment[] }) {
  const add = useAddExtensionStore();
  const [url, setUrl] = useState('');

  return (
    <div className="space-y-3">
      {stores.length > 0 && (
        <ul className="space-y-1">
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
          className="field w-auto flex-1"
        />
        <button
          type="submit"
          disabled={add.isPending}
          className={buttonClass('primary')}
        >
          {add.isPending ? 'Añadiendo…' : 'Añadir'}
        </button>
      </form>
      {add.isError && (
        <ErrorText>No se pudo añadir el repositorio: {add.error.message}</ErrorText>
      )}
    </div>
  );
}

function StoreRow({ store }: { store: ExtensionStoreItemFragment }) {
  const remove = useRemoveExtensionStore();

  return (
    <li data-testid="store-row" className="flex items-center gap-3 py-1.5">
      <span className="shrink-0 rounded-md bg-raised px-2 py-1 text-xs font-bold text-soft">{store.badgeLabel}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {store.contactWebsite ? (
            <a href={store.contactWebsite} target="_blank" rel="noopener noreferrer" className="hover:underline">
              {store.name}
            </a>
          ) : (
            store.name
          )}
          {store.isLegacy && <span className="ml-2 text-xs font-normal text-faint">(formato antiguo)</span>}
        </p>
        <p className="truncate text-xs text-muted" title={store.indexUrl}>
          {store.indexUrl}
        </p>
        {remove.isError && (
          <p role="alert" className="text-[0.8125rem] text-danger">
            Error: {remove.error.message}
          </p>
        )}
      </div>
      <ConfirmButton
        question="¿Quitar?"
        busy={remove.isPending}
        ariaLabel={`Quitar ${store.name}`}
        className={iconButtonClass('ghost', 'size-9 hover:text-danger')}
        onConfirm={() => remove.mutate(store.indexUrl)}
      >
        <Icon name="trash" className="size-4.5" />
      </ConfirmButton>
    </li>
  );
}
