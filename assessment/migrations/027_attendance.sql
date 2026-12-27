CREATE TABLE bms_form_teachers(
 class_id uuid PRIMARY KEY REFERENCES bms_classes, teacher_id uuid NOT NULL REFERENCES bms_users);
CREATE TABLE bms_holidays(day date PRIMARY KEY, reason text NOT NULL);
CREATE TABLE bms_registers(
 class_id uuid REFERENCES bms_classes,day date,period_id uuid NOT NULL REFERENCES bms_periods,
 revision integer NOT NULL DEFAULT 1,submitted boolean NOT NULL,author uuid NOT NULL REFERENCES bms_users,
 PRIMARY KEY(class_id,day));
CREATE TABLE bms_marks(
 class_id uuid NOT NULL,day date,student_id uuid REFERENCES bms_students,
 status text NOT NULL CHECK(status IN ('Present','Absent','Late','Excused','Sick')),
 PRIMARY KEY(student_id,day),FOREIGN KEY(class_id,day) REFERENCES bms_registers);
CREATE TABLE bms_corrections(
 id uuid PRIMARY KEY,student_id uuid NOT NULL,day date NOT NULL,
 previous text NOT NULL,requested text NOT NULL,reason text NOT NULL,author uuid REFERENCES bms_users,
 reviewer uuid REFERENCES bms_users,approved boolean,created_at timestamptz DEFAULT now(),
 FOREIGN KEY(student_id,day) REFERENCES bms_marks);
CREATE UNIQUE INDEX bms_pending_change ON bms_corrections(student_id,day) WHERE approved IS NULL;
CREATE TABLE bms_sms_contacts(student_id uuid PRIMARY KEY REFERENCES bms_students,phone text NOT NULL);
CREATE TABLE bms_attendance_sms(student_id uuid,day date,state text NOT NULL,
 PRIMARY KEY(student_id,day),FOREIGN KEY(student_id,day) REFERENCES bms_marks);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['bms_form_teachers','bms_holidays','bms_registers','bms_marks','bms_corrections','bms_sms_contacts','bms_attendance_sms'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
 END LOOP;
END $$;
