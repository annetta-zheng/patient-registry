import { Paper } from "@mantine/core";
import { useDocumentTitle } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { formatFullName, type Patient, type PatientInput } from "@patient-records/shared";
import { usePatient } from "../api/patients";
import { useListReturn } from "../listReturn";
import { PageHeader } from "../components/PageHeader";
import { PatientUnavailable } from "../components/PageStates";
import { PatientForm } from "../components/PatientForm";
import { useStillOnPage } from "../components/useStillOnPage";
import { useSavePatientEdit } from "./useSavePatientEdit";

export function PatientEditPage() {
  const { id = "" } = useParams();
  const patientQuery = usePatient(id);
  const patient = patientQuery.data;

  useDocumentTitle(
    patient
      ? `Edit ${formatFullName(patient)} · Patient Records`
      : "Edit patient · Patient Records",
  );

  const loadLatest = async () => (await patientQuery.refetch({ throwOnError: true })).data!;

  // Once the form is open it stays, even if a later refresh fails: it may hold unsaved typing.
  if (!patient) return <PatientUnavailable query={patientQuery} />;
  return <EditPatient key={patient.id} patient={patient} loadLatest={loadLatest} />;
}

interface EditPatientProps {
  patient: Patient;
  loadLatest: () => Promise<Patient>;
}

function EditPatient({ patient, loadLatest }: EditPatientProps) {
  const navigate = useNavigate();
  const { listReturn } = useListReturn();
  // The version the form was opened with. It does not follow a background refresh, because that
  // would pass off an edit of the old version as one made to the new version.
  const [opened] = useState(patient);
  const { save, dialogs } = useSavePatientEdit(opened, loadLatest);
  const stillOnPage = useStillOnPage();
  const detailPath = `/patients/${opened.id}`;

  const handleSubmit = async (input: PatientInput) => {
    const updated = await save(input);
    if (!updated) return;

    notifications.show({
      color: "green",
      message: `Changes to ${formatFullName(updated)} were saved.`,
    });
    // The provider may have gone elsewhere while the save was running: leave them there.
    if (stillOnPage()) navigate(detailPath, { state: listReturn });
  };

  return (
    <>
      <PageHeader
        title={`Edit ${formatFullName(opened)}`}
        back={{ to: detailPath, label: "Back to patient", state: listReturn }}
      />
      <Paper withBorder p="lg">
        <PatientForm
          patient={opened}
          submitLabel="Save changes"
          onSubmit={handleSubmit}
          onCancel={() => navigate(detailPath, { state: listReturn })}
        />
      </Paper>
      {dialogs}
    </>
  );
}
