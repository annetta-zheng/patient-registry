import { useCallback, useEffect, useRef } from "react";

/**
 * Says whether the component is still on the page. A save keeps running after
 * the provider has gone elsewhere, and when it finishes it must not pull them
 * back to the page they left.
 */
export function useStillOnPage(): () => boolean {
  const onPage = useRef(true);
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);
  return useCallback(() => onPage.current, []);
}
