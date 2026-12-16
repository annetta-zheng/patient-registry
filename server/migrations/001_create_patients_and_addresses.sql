-- Patients and their addresses.
--
-- The database repeats the rules that matter most (required fields, the status
-- enum, value formats) so that a bug in the API layer cannot store a bad row.

CREATE TYPE patient_status AS ENUM ('Inquiry', 'Onboarding', 'Active', 'Churned');

CREATE TABLE patients (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name    text NOT NULL CHECK (char_length(first_name) BETWEEN 1 AND 100),
  middle_name   text CHECK (char_length(middle_name) BETWEEN 1 AND 100),
  last_name     text NOT NULL CHECK (char_length(last_name) BETWEEN 1 AND 100),
  -- DATE has no time or time zone, which is exactly what a birthday is.
  date_of_birth date NOT NULL CHECK (date_of_birth >= DATE '1900-01-01'),
  status        patient_status NOT NULL DEFAULT 'Inquiry',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Supports the default list order and sorting by name.
CREATE INDEX patients_name_idx ON patients (lower(last_name), lower(first_name));
CREATE INDEX patients_status_idx ON patients (status);

CREATE TABLE addresses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- UNIQUE means one address per patient today. Dropping the constraint (and
  -- adding a "kind" column) is all it takes to allow home and billing addresses.
  patient_id  uuid NOT NULL UNIQUE REFERENCES patients (id) ON DELETE CASCADE,
  line1       text NOT NULL CHECK (char_length(line1) BETWEEN 1 AND 200),
  line2       text CHECK (char_length(line2) BETWEEN 1 AND 200),
  city        text NOT NULL CHECK (char_length(city) BETWEEN 1 AND 100),
  state       char(2) NOT NULL CHECK (state ~ '^[A-Z]{2}$'),
  postal_code text NOT NULL CHECK (postal_code ~ '^[0-9]{5}(-[0-9]{4})?$'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
