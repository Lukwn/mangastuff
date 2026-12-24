/** The request did not get to the server, or no answer came back. */
export class ConnectionError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ConnectionError';
  }
}

/** `fetch` whose failure can be shown: what browsers say is technical, in English and different in each. */
export async function serverFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  server = 'el servidor',
): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    // An abort is not a failure, whatever its reason is.
    if (init?.signal?.aborted || !(error instanceof TypeError)) throw error;
    throw new ConnectionError(`No hay conexión con ${server}.`, { cause: error });
  }
}
