CREATE TABLE payment_receipt_sequence (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_number INTEGER NOT NULL CHECK (last_number BETWEEN 1051 AND 9007199254740991)
);

INSERT INTO payment_receipt_sequence (id, last_number) VALUES (1, 1051);
