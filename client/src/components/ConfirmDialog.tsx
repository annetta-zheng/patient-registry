import { Button, Group, Modal } from "@mantine/core";
import type { ReactNode } from "react";

interface ConfirmDialogProps {
  opened: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  /** True while the confirmed action is running. */
  loading?: boolean;
  /** Red for an action that destroys something; the primary colour for one that only proceeds. */
  danger?: boolean;
  /** True while something in the dialog still has to be filled in. */
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * Asks before something that cannot be undone. Focus starts on the safe choice,
 * so pressing Enter by reflex does not confirm, and Escape closes the dialog.
 */
export function ConfirmDialog({
  opened,
  title,
  children,
  confirmLabel,
  cancelLabel,
  loading = false,
  danger = true,
  confirmDisabled = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <Modal.Root opened={opened} onClose={onClose} centered closeOnClickOutside={!loading}>
      <Modal.Overlay />
      <Modal.Content>
        <Modal.Body p="lg">
          {/* Modal.Title names the dialog for screen readers (aria-labelledby). */}
          <Modal.Title fw={650} fz="lg" mb="xs">
            {title}
          </Modal.Title>
          {children}
          <Group justify="flex-end" mt="lg">
            <Button variant="default" onClick={onClose} disabled={loading} data-autofocus>
              {cancelLabel}
            </Button>
            <Button
              color={danger ? "red" : undefined}
              onClick={onConfirm}
              loading={loading}
              disabled={confirmDisabled}
            >
              {confirmLabel}
            </Button>
          </Group>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
}
