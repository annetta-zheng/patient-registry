import { useLocation } from "react-router-dom";

/**
 * The patient list as the provider left it: its search, filter, sort and page.
 * The list passes this on when a patient is opened or added, and each page
 * passes it to the next, so "All patients" goes back to the same view. It
 * travels in the router's state and not in the address, so a patient's link is
 * the same wherever it was opened from.
 */
export interface ListReturn {
  listSearch: string;
}

function isListReturn(state: unknown): state is ListReturn {
  const listSearch = (state as Partial<ListReturn> | null)?.listSearch;
  return typeof listSearch === "string" && listSearch.startsWith("?");
}

/**
 * Where "All patients" should go from this page, and the state to give any
 * link or navigation that should keep remembering it. Opened from a bookmark
 * or a new tab there is nothing to remember, and the list opens as usual.
 */
export function useListReturn(): { listPath: string; listReturn: ListReturn | undefined } {
  const { state } = useLocation() as { state: unknown };
  const listReturn = isListReturn(state) ? { listSearch: state.listSearch } : undefined;
  return { listPath: `/patients${listReturn?.listSearch ?? ""}`, listReturn };
}
