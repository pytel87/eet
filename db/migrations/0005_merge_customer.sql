-- Patient identification becomes one free-text field: keep the identifier as a second line.
UPDATE "sales"
   SET "customer_name" = concat_ws(E'\n', nullif("customer_name", ''), nullif("customer_id", ''))
 WHERE nullif("customer_id", '') IS NOT NULL;
