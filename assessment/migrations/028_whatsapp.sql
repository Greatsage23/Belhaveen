CREATE TABLE bms_whatsapp_contacts(
 student_id uuid PRIMARY KEY REFERENCES bms_students,
 phone text NOT NULL CHECK(phone ~ '^[+]233[25][0-9]{8}$'),
 confirmed_by uuid NOT NULL REFERENCES bms_users,
 confirmed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE bms_whatsapp_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bms_whatsapp_contacts FROM PUBLIC;
