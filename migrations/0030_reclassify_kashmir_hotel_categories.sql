-- Reclassify only the category field for the listed Kashmir hotel records.
-- Each update checks the original category so unexpected edits are left untouched.
UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Classic - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10024SRG'
  AND json_extract(details_json, '$.category') = 'Premium';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Comfort - 2-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10021SRG'
  AND json_extract(details_json, '$.category') = 'Deluxe';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Premium - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10019SRG'
  AND json_extract(details_json, '$.category') = 'Premium Plus';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Premium - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10018SRG'
  AND json_extract(details_json, '$.category') = 'Premium Plus';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Comfort - 2-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10017SRG'
  AND json_extract(details_json, '$.category') = 'Deluxe';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Comfort - 2-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10016SRG'
  AND json_extract(details_json, '$.category') = 'Premium';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Premium - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10014SRG'
  AND json_extract(details_json, '$.category') = 'Premium Plus';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Comfort - 2-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10012SRG'
  AND json_extract(details_json, '$.category') = 'Deluxe';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Comfort - 2-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10010SRG'
  AND json_extract(details_json, '$.category') = 'Premium';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Classic - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10009SRG'
  AND json_extract(details_json, '$.category') = 'Premium';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Comfort - 2-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10004SRG'
  AND json_extract(details_json, '$.category') = 'Deluxe';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Classic - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10003SRG'
  AND json_extract(details_json, '$.category') = 'Premium';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Classic - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10023GLM'
  AND json_extract(details_json, '$.category') = 'Premium';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Classic - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10022GLM'
  AND json_extract(details_json, '$.category') = 'Premium';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Comfort - 2-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10013GLM'
  AND json_extract(details_json, '$.category') = 'Deluxe';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Classic - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10020PHL'
  AND json_extract(details_json, '$.category') = 'Premium';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Comfort - 2-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10011PHL'
  AND json_extract(details_json, '$.category') = 'Deluxe';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Classic - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10008PHL'
  AND json_extract(details_json, '$.category') = 'Premium';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Comfort - 2-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10007PHL'
  AND json_extract(details_json, '$.category') = 'Deluxe';

UPDATE hotel_registrations
SET details_json = json_set(details_json, '$.category', 'Premium - 3-star'),
    version = version + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE hotel_id = 'AVELOF_HTL_10006PHL'
  AND json_extract(details_json, '$.category') = 'Premium';