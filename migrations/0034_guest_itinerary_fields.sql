ALTER TABLE guest_management ADD COLUMN end_date TEXT NOT NULL DEFAULT '';
ALTER TABLE guest_management ADD COLUMN tickets_booked TEXT NOT NULL DEFAULT 'not-sure';