import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Suwayomi's cache changes rarely while reading; avoid refetch storms.
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
    mutations: {
      // Mutations may trigger remote scraping: never retry them blindly.
      retry: 0,
    },
  },
});
