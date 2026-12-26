UPDATE bms_admission_settings SET value=jsonb_set(value,'{enabled}','true'::jsonb) WHERE id=true;
UPDATE bms_admission_classes SET enabled=true,opens=NULL,closes=NULL WHERE year='2026/2027';
