import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { TrackerItemFragment } from '../../graphql/generated/graphql';
import { trackersQueryOptions, useConnectTracker, useDisconnectTracker } from './tracking-queries';
import { isTrackerReady, oauthUrl } from './tracking-utils';

/** Accounts on sites with reading lists: connect and disconnect. */
export function TrackersPage() {
  const trackers = useQuery(trackersQueryOptions());
  const location = useLocation();
  const failed: unknown = (location.state as { trackerError?: unknown } | null)?.trackerError;

  return (
    <section className="mx-auto max-w-2xl space-y-5">
      <Link to="/" className="text-sm text-neutral-400 hover:text-white">
        ← Inicio
      </Link>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Seguimiento</h1>
        <p className="text-sm text-neutral-400">
          Conecta tu cuenta y, en la ficha de cada manga, pulsa «Seguimiento» para enlazarlo. Cuando termines un
          capítulo, aquí o en la app de Android, se apunta en tu lista.
        </p>
      </div>

      {typeof failed === 'string' && (
        <p role="alert" className="rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-300">
          No se pudo conectar: {failed}
        </p>
      )}

      {trackers.isPending ? (
        <p className="text-sm text-neutral-500">Cargando…</p>
      ) : trackers.isError ? (
        <p className="text-sm text-neutral-400">No se pudieron cargar las webs: {trackers.error.message}</p>
      ) : (
        <ul className="divide-y divide-neutral-900 rounded-lg border border-neutral-900">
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
    <li className="space-y-3 px-4 py-3" data-testid="tracker-row">
      <div className="flex items-center gap-3">
        <img src={tracker.icon} alt="" className="size-9 shrink-0 rounded-md bg-neutral-900" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-medium">{tracker.name}</h2>
          {ready ? (
            <p className="text-xs text-emerald-400">Conectado</p>
          ) : (
            tracker.isLoggedIn && <p className="text-xs text-amber-400">El permiso ha caducado</p>
          )}
        </div>
        {tracker.isLoggedIn && (
          <button
            type="button"
            disabled={disconnect.isPending}
            onClick={() => disconnect.mutate(tracker.id)}
            className="rounded-md px-3 py-1.5 text-sm text-neutral-400 hover:text-white disabled:opacity-50"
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
              className="rounded-md bg-neutral-100 px-3 py-1.5 text-sm font-medium text-black hover:bg-white"
            >
              Conectar
            </button>
          ) : (
            <button
              type="button"
              aria-expanded={formOpen}
              onClick={() => setFormOpen((open) => !open)}
              className="rounded-md bg-neutral-100 px-3 py-1.5 text-sm font-medium text-black hover:bg-white"
            >
              Conectar
            </button>
          ))}
      </div>
      {disconnect.isError && <p className="text-xs text-red-400">{disconnect.error.message}</p>}
      {formOpen && !ready && <CredentialsForm tracker={tracker} onDone={() => setFormOpen(false)} />}
    </li>
  );
}

const FIELD =
  'w-full rounded-md border border-neutral-800 bg-black px-3 py-2 text-sm text-neutral-100 focus:border-neutral-500 focus:outline-none';

function CredentialsForm({ tracker, onDone }: { tracker: TrackerItemFragment; onDone: () => void }) {
  const connect = useConnectTracker();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    connect.mutate({ trackerId: tracker.id, username: username.trim(), password }, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      <p className="text-xs text-neutral-500">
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
          className={FIELD}
        />
        <input
          required
          type="password"
          aria-label={`Contraseña de ${tracker.name}`}
          placeholder="Contraseña"
          autoComplete="off"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={FIELD}
        />
        <button
          type="submit"
          disabled={connect.isPending}
          className="shrink-0 rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-black hover:bg-white disabled:opacity-50"
        >
          {connect.isPending ? 'Conectando…' : 'Entrar'}
        </button>
      </div>
      {connect.isError && (
        <p role="alert" className="text-xs text-red-400">
          No se pudo conectar: {connect.error.message}
        </p>
      )}
    </form>
  );
}
