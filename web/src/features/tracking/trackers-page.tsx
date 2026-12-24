import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useLocation } from 'react-router';
import { ErrorBanner, ErrorText, LoadingText } from '../../components/feedback';
import { PageHeader } from '../../components/page-header';
import { buttonClass } from '../../components/styles';
import type { TrackerItemFragment } from '../../graphql/generated/graphql';
import { trackersQueryOptions, useConnectTracker, useDisconnectTracker } from './tracking-queries';
import { isTrackerReady, oauthUrl } from './tracking-utils';

/** Accounts on sites with reading lists: connect and disconnect. */
export function TrackersPage() {
  const trackers = useQuery(trackersQueryOptions());
  const location = useLocation();
  const failed: unknown = (location.state as { trackerError?: unknown } | null)?.trackerError;

  return (
    <section className="space-y-7">
      <PageHeader title="Seguimiento">
        Conecta tu cuenta y, en la ficha de cada manga, pulsa «Seguimiento» para enlazarlo. Cuando termines un capítulo,
        aquí o en la app de Android, se apunta en tu lista.
      </PageHeader>

      {typeof failed === 'string' && <ErrorBanner>No se pudo conectar: {failed}</ErrorBanner>}

      {trackers.isPending ? (
        <LoadingText>Cargando…</LoadingText>
      ) : trackers.isError ? (
        <ErrorBanner onRetry={() => void trackers.refetch()}>
          No se pudieron cargar las webs: {trackers.error.message}
        </ErrorBanner>
      ) : (
        <ul className="grid grid-cols-1 items-start gap-2.5 lg:grid-cols-2 2xl:grid-cols-3">
          {trackers.data.map((tracker) => (
            <TrackerRow key={tracker.id} tracker={tracker} />
          ))}
        </ul>
      )}
    </section>
  );
}

function TrackerRow({ tracker }: { tracker: TrackerItemFragment }) {
  const [formOpen, setFormOpen] = useState(false);
  const disconnect = useDisconnectTracker();
  const { authUrl } = tracker;
  const ready = isTrackerReady(tracker);

  return (
    <li className="space-y-4 panel p-4" data-testid="tracker-row">
      <div className="flex items-center gap-4">
        <img src={tracker.icon} alt="" className="size-11 shrink-0 bg-raised" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[0.9375rem] font-semibold">{tracker.name}</h2>
          {ready ? (
            <p className="text-[0.8125rem] font-medium text-ok">Conectado</p>
          ) : (
            tracker.isLoggedIn && <p className="text-[0.8125rem] font-medium text-danger">El permiso ha caducado</p>
          )}
        </div>
        {tracker.isLoggedIn && (
          <button
            type="button"
            disabled={disconnect.isPending}
            onClick={() => disconnect.mutate(tracker.id)}
            className={buttonClass('ghost', 'sm')}
          >
            Desconectar
          </button>
        )}
        {!ready &&
          (authUrl ? (
            <button
              type="button"
              // Same tab: the site comes back to this one.
              onClick={() => window.location.assign(oauthUrl({ ...tracker, authUrl }, window.location.origin))}
              className={buttonClass('secondary', 'sm')}
            >
              Conectar
            </button>
          ) : (
            <button
              type="button"
              aria-expanded={formOpen}
              onClick={() => setFormOpen((open) => !open)}
              className={buttonClass('secondary', 'sm')}
            >
              Conectar
            </button>
          ))}
      </div>
      {disconnect.isError && <ErrorText>{disconnect.error.message}</ErrorText>}
      {formOpen && !ready && <CredentialsForm tracker={tracker} onDone={() => setFormOpen(false)} />}
    </li>
  );
}

function CredentialsForm({ tracker, onDone }: { tracker: TrackerItemFragment; onDone: () => void }) {
  const connect = useConnectTracker();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    connect.mutate({ trackerId: tracker.id, username: username.trim(), password }, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-[0.8125rem] text-muted">
        Usuario y contraseña de {tracker.name}, no los de este lector. Se guardan en tu servidor.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          required
          aria-label={`Usuario de ${tracker.name}`}
          placeholder="Usuario o correo"
          autoComplete="off"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className="field"
        />
        <input
          required
          type="password"
          aria-label={`Contraseña de ${tracker.name}`}
          placeholder="Contraseña"
          autoComplete="off"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="field"
        />
        <button
          type="submit"
          disabled={connect.isPending}
          className={buttonClass('primary')}
        >
          {connect.isPending ? 'Conectando…' : 'Entrar'}
        </button>
      </div>
      {connect.isError && (
        <ErrorText>No se pudo conectar: {connect.error.message}</ErrorText>
      )}
    </form>
  );
}
