import { useQuery } from "@tanstack/react-query";
import { fiveDigitZip, type ZipCodeMatch } from "@patient-records/shared";
import { ApiError, request } from "./http";

/**
 * Looks up the city and state for a ZIP code. `data` is null when the ZIP code
 * is not recognised, and the query stays idle until a whole ZIP code is typed.
 */
export function useZipCodeMatch(typed: string, enabled: boolean) {
  const postalCode = typed.trim();

  return useQuery({
    queryKey: ["zip-codes", postalCode],
    queryFn: async (): Promise<ZipCodeMatch | null> => {
      try {
        // A stalled lookup must not keep the form waiting indefinitely.
        return await request<ZipCodeMatch>(`/api/zip-codes/${postalCode}`, {
          signal: AbortSignal.timeout(5000),
        });
      } catch (error) {
        if (error instanceof ApiError && error.code === "ZIP_CODE_NOT_FOUND") return null;
        throw error;
      }
    },
    enabled: enabled && fiveDigitZip(postalCode) !== null,
    staleTime: Infinity,
    retry: false,
  });
}
