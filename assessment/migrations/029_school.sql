ALTER TABLE bms_users DROP CONSTRAINT bms_users_role_check;
ALTER TABLE bms_users ADD CONSTRAINT bms_users_role_check CHECK(role IN ('administrator','headteacher','teacher','student','parent','accountant'));
CREATE TABLE bms_ledger(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,request uuid NOT NULL,student_id uuid REFERENCES bms_students,
 period_id uuid NOT NULL REFERENCES bms_periods,kind text NOT NULL CHECK(kind IN ('charge','discount','payment','expense')),
 amount bigint NOT NULL CHECK(amount>0),label text NOT NULL,method text,author uuid NOT NULL REFERENCES bms_users,
 posted timestamptz DEFAULT now(),void_reason text,UNIQUE(request,student_id));
CREATE UNIQUE INDEX bms_expense_key ON bms_ledger(request) WHERE student_id IS NULL;
CREATE TABLE bms_fee_rules(id uuid PRIMARY KEY,class_id uuid REFERENCES bms_classes,period_id uuid REFERENCES bms_periods,
 label text NOT NULL,amount bigint NOT NULL CHECK(amount>0),UNIQUE(class_id,period_id,label));
CREATE TABLE bms_progressions(student_id uuid REFERENCES bms_students,year text,source uuid NOT NULL REFERENCES bms_classes,
 destination uuid REFERENCES bms_classes,author uuid NOT NULL REFERENCES bms_users,created_at timestamptz DEFAULT now(),
 PRIMARY KEY(student_id,year));
CREATE TABLE bms_schedule(id uuid PRIMARY KEY,period_id uuid NOT NULL REFERENCES bms_periods,
 class_id uuid NOT NULL REFERENCES bms_classes,subject_id uuid NOT NULL REFERENCES bms_subjects,
 teacher_id uuid NOT NULL REFERENCES bms_users,weekday int CHECK(weekday BETWEEN 1 AND 5),slot int CHECK(slot BETWEEN 1 AND 12),
 UNIQUE(period_id,class_id,weekday,slot),UNIQUE(period_id,teacher_id,weekday,slot));
CREATE TABLE bms_work(id uuid PRIMARY KEY,kind text NOT NULL CHECK(kind IN ('Homework','Digital Library','Calendar')),
 class_id uuid REFERENCES bms_classes,subject_id uuid REFERENCES bms_subjects,author uuid NOT NULL REFERENCES bms_users,
 title text NOT NULL,body text NOT NULL,url text,day date,created_at timestamptz DEFAULT now(),archived boolean DEFAULT false);
CREATE TABLE bms_answers(work_id uuid REFERENCES bms_work,student_id uuid REFERENCES bms_students,answer text NOT NULL,
 submitted timestamptz DEFAULT now(),score numeric CHECK(score BETWEEN 0 AND 100),feedback text,PRIMARY KEY(work_id,student_id));
CREATE TABLE bms_staff_time(staff_id uuid REFERENCES bms_users,day date DEFAULT (now() AT TIME ZONE 'UTC')::date,
 arrival timestamptz DEFAULT now(),departure timestamptz,PRIMARY KEY(staff_id,day));
ALTER TABLE bms_report_details ADD COLUMN decision text;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['bms_ledger','bms_fee_rules','bms_progressions','bms_schedule','bms_work','bms_answers','bms_staff_time'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
 END LOOP;
END $$;
CREATE TABLE bms_items(id uuid PRIMARY KEY,name text UNIQUE NOT NULL,location text NOT NULL,minimum int NOT NULL CHECK(minimum>=0));
CREATE TABLE bms_stock(id uuid PRIMARY KEY,item uuid NOT NULL REFERENCES bms_items,quantity int NOT NULL,reason text NOT NULL,
 author uuid NOT NULL REFERENCES bms_users,posted timestamptz DEFAULT now());
CREATE TABLE bms_pay(id uuid PRIMARY KEY,staff_id uuid NOT NULL REFERENCES bms_users,month text NOT NULL,
 basic bigint NOT NULL,extra bigint NOT NULL,deductions bigint NOT NULL,notes text NOT NULL,author uuid REFERENCES bms_users,
 approved_by uuid REFERENCES bms_users,paid_at timestamptz,reference text,UNIQUE(staff_id,month),
 CHECK(basic>0 AND extra>=0 AND deductions>=0 AND basic+extra>=deductions));
CREATE TABLE bms_alumni(student_id uuid PRIMARY KEY REFERENCES bms_students,year text NOT NULL,contact text,notes text);
ALTER TABLE bms_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE bms_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE bms_pay ENABLE ROW LEVEL SECURITY;
ALTER TABLE bms_alumni ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bms_items,bms_stock,bms_pay,bms_alumni FROM PUBLIC;
