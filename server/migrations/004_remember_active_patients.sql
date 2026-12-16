-- Remembers that a patient has been Active, so the record of someone who received
-- care cannot be deleted later. The status alone does not say this: an Active
-- patient can be moved back to Onboarding and then to Inquiry to undo a misclick,
-- and an Inquiry can otherwise be deleted. The service sets the flag and never
-- clears it (setsHasBeenActive in shared/src/statusRules.ts).
--
-- For patients already stored, the history is unknown. Active ones are marked,
-- and so are Churned ones, because by default a churned patient was once Active
-- and keeping a record is the safer mistake.

ALTER TABLE patients
  ADD COLUMN has_been_active boolean NOT NULL DEFAULT false;

UPDATE patients
SET has_been_active = true
WHERE status IN ('Active', 'Churned');
