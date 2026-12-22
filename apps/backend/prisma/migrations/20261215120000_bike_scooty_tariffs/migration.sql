INSERT INTO "vehicle_categories" ("name", "slug", "description", "baseFare")
VALUES
  ('Bike', 'bike', 'Bike passenger rides', 28),
  ('Scooty', 'scooty', 'Scooty passenger rides', 32)
ON CONFLICT ("slug") DO UPDATE
SET
  "name" = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "baseFare" = EXCLUDED."baseFare",
  "active" = TRUE,
  "updatedAt" = NOW();

INSERT INTO "service_types" ("vehicleCategoryId", "name", "code", "description", "active")
SELECT category."id", service."name", service."code", service."description", TRUE
FROM (
  VALUES
    ('bike', 'Bike', 'BIKE', 'RAVERO Bike progressive fare'),
    ('scooty', 'Scooty', 'SCOOTY', 'RAVERO Scooty progressive fare')
) AS service(category_slug, "name", "code", "description")
JOIN "vehicle_categories" AS category ON category."slug" = service.category_slug
ON CONFLICT ("code") DO UPDATE
SET
  "vehicleCategoryId" = EXCLUDED."vehicleCategoryId",
  "name" = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "active" = TRUE,
  "updatedAt" = NOW();
