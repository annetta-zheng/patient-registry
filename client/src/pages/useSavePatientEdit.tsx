import type { Patient, PatientInput } from "@patient-records/shared";
import { ApiError } from "../api/http";
import { useUpdatePatient } from "../api/patients";
import { useDuplicateWarning } from "../components/useDuplicateWarning";
import { useMergeConflicts } from "../components/useMergeConflicts";
import { mergeEdits } from "../mergeEdits";

/**
 * Saves an edit of `opened`, the version the form started from. If the patient
 * was saved elsewhere in between, the two edits are merged and saved as an edit
 * of the newer version, as often as it takes.
 *
 * `save` resolves to the stored patient, or to null when the provider goes back
 * to the form from a dialog. Render `dialogs` once on the page.
 */
export function useSavePatientEdit(opened: Patient, loadLatest: () => Promise<Patient>) {
  const updatePatient = useUpdatePatient(opened.id);
  const duplicates = useDuplicateWarning("Save anyway");
  const conflicts = useMergeConflicts();

  /** Resolves to null when `base` is no longer the stored version. */
  const trySave = async (input: PatientInput, base: Patient): Promise<Patient | null> => {
    try {
      return await updatePatient.mutateAsync({ ...input, version: base.version });
    } catch (error) {
      if (error instanceof ApiError && error.code === "OUTDATED_VERSION") return null;
      throw error;
    }
  };

  const save = async (input: PatientInput): Promise<Patient | null> => {
    let edit = input;
    let base = opened;
    // Stored already, or let through by the provider: no need to ask about it (again).
    let confirmedIdentity: PatientInput = opened;

    while (true) {
      const confirmed = await duplicates.confirmSave(edit, {
        patientId: opened.id,
        confirmedIdentity,
      });
      if (!confirmed) return null;
      confirmedIdentity = edit;

      const saved = await trySave(edit, base);
      if (saved) return saved;

      const theirs = await loadLatest();
      const { merged, conflicts: fields } = mergeEdits(base, edit, theirs);
      const resolved =
        fields.length > 0
          ? await conflicts.resolveConflicts({ fields, mine: merged, theirs })
          : merged;
      if (!resolved) return null;

      edit = resolved;
      base = theirs;
    }
  };

  return {
    save,
    dialogs: (
      <>
        {duplicates.dialog}
        {conflicts.dialog}
      </>
    ),
  };
}
