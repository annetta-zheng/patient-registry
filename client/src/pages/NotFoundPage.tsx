import { Button } from "@mantine/core";
import { useDocumentTitle } from "@mantine/hooks";
import { Link } from "react-router-dom";
import { EmptyState } from "../components/PageStates";

export function NotFoundPage() {
  useDocumentTitle("Page not found · Patient Records");

  return (
    <EmptyState
      title="Page not found"
      message="There is nothing at this address."
      action={
        <Button component={Link} to="/patients" variant="light">
          Go to all patients
        </Button>
      }
    />
  );
}
