-- Add FK from bookings.package_id → customer_packages.id
-- Needed so Supabase can resolve the JOIN in the dashboard query.
-- ON DELETE SET NULL: if a package is deleted, bookings keep their history but lose the link.

ALTER TABLE bookings
  ADD CONSTRAINT bookings_package_id_fkey
  FOREIGN KEY (package_id)
  REFERENCES customer_packages(id)
  ON DELETE SET NULL;
