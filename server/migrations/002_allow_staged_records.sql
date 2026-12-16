-- A record now arrives in stages: an inquiry may have only a name and a ZIP
-- code. Date of birth and every address part become optional here.
--
-- The rule that an Active patient needs all of them lives in the shared
-- package (statusRules.ts), not in a constraint. It spans two tables and is a
-- product rule that may change, so it is kept in one place in code. The
-- database keeps the rules that never change: formats, the enum, one address
-- per patient.

ALTER TABLE patients
  ALTER COLUMN date_of_birth DROP NOT NULL;

ALTER TABLE addresses
  ALTER COLUMN line1 DROP NOT NULL,
  ALTER COLUMN city DROP NOT NULL,
  ALTER COLUMN state DROP NOT NULL,
  ALTER COLUMN postal_code DROP NOT NULL,
  -- An address row with nothing in it is not an address: the row is removed instead.
  ADD CONSTRAINT addresses_not_empty
    CHECK (num_nonnulls(line1, line2, city, state, postal_code) > 0);

-- The list can now sort by when a patient was added.
CREATE INDEX patients_created_at_idx ON patients (created_at);
