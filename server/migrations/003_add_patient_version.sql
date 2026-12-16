-- Counts the writes to a patient, so a save can say which version it edited and
-- be refused if that is no longer the stored one. A counter cannot repeat a
-- value or run backwards, as a clock can. An address change counts too: the
-- repository raises the version with every change to the record.

ALTER TABLE patients
  ADD COLUMN version integer NOT NULL DEFAULT 1;
