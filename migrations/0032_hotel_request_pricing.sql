ALTER TABLE hotel_registrations ADD COLUMN updated_submitted_price REAL NOT NULL DEFAULT 0 CHECK (updated_submitted_price >= 0);
ALTER TABLE hotel_registrations ADD COLUMN updated_price REAL NOT NULL DEFAULT 0 CHECK (updated_price >= 0);
UPDATE hotel_registrations SET updated_submitted_price = submitted_price, updated_price = price;
ALTER TABLE hotel_registrations DROP COLUMN submitted_price;
ALTER TABLE hotel_registrations DROP COLUMN price;
ALTER TABLE hotel_registrations RENAME COLUMN updated_submitted_price TO submitted_price;
ALTER TABLE hotel_registrations RENAME COLUMN updated_price TO price;