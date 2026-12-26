ALTER TABLE bms_users ADD COLUMN department text CHECK(department IN ('jhs','primary')),
 ADD COLUMN head_classes uuid[];
ALTER TABLE bms_classes ADD COLUMN department text CHECK(department IN ('jhs','primary'));
UPDATE bms_classes SET department=CASE
 WHEN level ~* '^(basic [789]|jhs)' OR name ~* '^basic [789]' THEN 'jhs'
 WHEN level ~* '^(cr.che|nursery|kg|kindergarten|primary|basic [1-6])' OR name ~* '^(cr.che|nursery|kg|kindergarten|primary|basic [1-6])' THEN 'primary' END;
UPDATE bms_users SET disabled=true,version=version+1 WHERE role='headteacher' AND login IN ('"headteacher"','headteacher');
UPDATE bms_sessions SET revoked=true WHERE user_id IN (SELECT id FROM bms_users WHERE role='headteacher');
INSERT INTO bms_users(id,name,role,login,password_hash,department,must_change)
VALUES(gen_random_uuid(),'JHS Headteacher','headteacher','jhshead','scrypt:87f0161f35d0a65acba9b880851f07e8:3901a97580fd638f189f3008b44b085e9c1494a1c6284fb67f52c2524fc6a67538f7c86d0b3fa98a588433e6cb92cb57a18176f406d3baf7e57ac9985a376908','jhs',true);
INSERT INTO bms_users(id,name,role,login,password_hash,department,must_change)
VALUES(gen_random_uuid(),'Creche, KG and Primary Headteacher','headteacher','primaryhead','scrypt:d8582e28cfba2dc279d316db003f3f56:7940b9fa9c3a9f2e6a891009abd87ba549552cd0df61abf9fa6934a06cc8b5cb89c7c11a580c20cf3061e7cb9a50d7c04afc40700927460c115717dbdd5031f3','primary',true);
