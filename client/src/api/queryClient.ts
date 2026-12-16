import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./http";

/** Retry when the server is unreachable or failing, but not when it said "no" (4xx). */
function shouldRetry(failureCount: number, error: unknown): boolean {
  const isClientError = error instanceof ApiError && error.status >= 400 && error.status < 500;
  return !isClientError && failureCount < 2;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, staleTime: 10_000 },
    },
  });
}
