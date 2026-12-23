-- Merge driver and vehicle amounts into one price, and replace union cab details with a union cab price.
UPDATE owner_bookings SET details = json_remove(
  json_set(
    details,
    '$.driverVehicleTotal', COALESCE(json_extract(details, '$.driverTotal'), 0) + COALESCE(json_extract(details, '$.vehicleTotal'), 0),
    '$.driverVehiclePaid', COALESCE(json_extract(details, '$.driverPaid'), 0) + COALESCE(json_extract(details, '$.vehiclePaid'), 0),
    '$.unionCabTotal', 0
  ),
  '$.driverTotal', '$.driverPaid', '$.vehicleTotal', '$.vehiclePaid', '$.unionIncluded', '$.unionDetails'
)
WHERE json_valid(details);
