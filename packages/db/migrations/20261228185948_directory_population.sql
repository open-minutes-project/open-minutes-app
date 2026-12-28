-- Sizes from the Census listing, filled in by the directory load that follows
-- each deploy's migrations. Special districts have neither.
ALTER TABLE jurisdiction_directory ADD COLUMN population INTEGER;
ALTER TABLE jurisdiction_directory ADD COLUMN enrollment INTEGER;
