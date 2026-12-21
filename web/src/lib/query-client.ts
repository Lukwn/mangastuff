import { QueryClient } from '@tanstack/react-query';
import { HttpError } from './graphql-client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Suwayomi's cache changes rarely while reading; avoid refetch storms.
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => !(error instanceof HttpError && error.status === 401) && failureCount < 1,
    },
    mutations: {
      // Mutations may trigger remote scraping: never retry them blindly.
      retry: 0,
    },
  },
});
