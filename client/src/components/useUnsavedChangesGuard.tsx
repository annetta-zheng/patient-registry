import { Text } from "@mantine/core";
import { useEffect } from "react";
import { useBlocker } from "react-router-dom";
import { ConfirmDialog } from "./ConfirmDialog";

/**
 * Asks before the provider leaves a form they have changed, so a slip on
 * Cancel, a link or the Back button does not throw their typing away. Closing
 * or reloading the tab gets the browser's own warning, the only one it allows.
 *
 * `hasUnsavedChanges` is asked at the moment of leaving. Render `dialog` once.
 */
export function useUnsavedChangesGuard(hasUnsavedChanges: () => boolean) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && hasUnsavedChanges(),
  );

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  });

  const dialog = (
    <ConfirmDialog
      opened={blocker.state === "blocked"}
      title="Leave without saving?"
      confirmLabel="Discard changes"
      cancelLabel="Keep editing"
      onConfirm={() => blocker.proceed?.()}
      onClose={() => blocker.reset?.()}
    >
      <Text size="sm">What you entered on this page has not been saved.</Text>
    </ConfirmDialog>
  );

  return { dialog };
}
