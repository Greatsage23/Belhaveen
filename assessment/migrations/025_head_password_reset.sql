DO $$
DECLARE target_id uuid;
BEGIN
  UPDATE bms_users SET password_hash='scrypt:0d2198311c6bb54af8299887b32820e8:44320e6bd4cf243218410f30c9bb58c43b595a20d18bf6ef5ed22b6d86f035a141a7b4cfdff67b59845c143d3fc8896bccd9373659444b4a21f93705996e8086',
    must_change=true, failures=0, locked_until=NULL, version=version+1
    WHERE login='jhshead' AND role='headteacher' AND department='jhs' AND NOT disabled
    RETURNING id INTO STRICT target_id;
  UPDATE bms_sessions SET revoked=true WHERE user_id=target_id;
  INSERT INTO bms_audit(action,target) VALUES ('headteacher-password-reset',target_id::text);
  UPDATE bms_users SET password_hash='scrypt:1157da42d531c648a5477d5398965d04:731d28ccf902b15dd83ee806806db02aeaf7a54e0bebc69448c0b9d755d72f277cec85134ba43651772939d70d6583dd9aff04e7f937ca12421ffa49b9492911',
    must_change=true, failures=0, locked_until=NULL, version=version+1
    WHERE login='primaryhead' AND role='headteacher' AND department='primary' AND NOT disabled
    RETURNING id INTO STRICT target_id;
  UPDATE bms_sessions SET revoked=true WHERE user_id=target_id;
  INSERT INTO bms_audit(action,target) VALUES ('headteacher-password-reset',target_id::text);
END $$;
