import { Paper } from "@mantine/core";
import { useDocumentTitle } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { useNavigate } from "react-router-dom";
import { formatFullName, type PatientInput } from "@patient-records/shared";
import { useCreatePatient } from "../api/patients";
import { useListReturn } from "../listReturn";
import { useDuplicateWarning } from "../components/useDuplicateWarning";
import { PageHeader } from "../components/PageHeader";
import { PatientForm } from "../components/PatientForm";
import { useStillOnPage } from "../components/useStillOnPage";

export function PatientCreatePage() {
  useDocumentTitle("Add patient · Patient Records");
  const navigate = useNavigate();
  const { listPath, listReturn } = useListReturn();
  const createPatient = useCreatePatient();
  const duplicates = useDuplicateWarning("Add anyway");
  const stillOnPage = useStillOnPage();

  const handleSubmit = async (input: PatientInput) => {
    if (!(await duplicates.confirmSave(input))) return;
    const patient = await createPatient.mutateAsync(input);
    notifications.show({ color: "green", message: `${formatFullName(patient)} was added.` });
    // The provider may have gone elsewhere while the save was running: leave them there.
    if (stillOnPage()) navigate(`/patients/${patient.id}`, { state: listReturn });
  };

  return (
    <>
      <PageHeader title="Add patient" back={{ to: listPath, label: "All patients" }} />
      <Paper withBorder p="lg">
        <PatientForm
          submitLabel="Add patient"
          onSubmit={handleSubmit}
          onCancel={() => navigate(listPath)}
        />
      </Paper>
      {duplicates.dialog}
    </>
  );
}
