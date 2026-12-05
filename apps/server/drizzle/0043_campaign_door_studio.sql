ALTER TABLE campaigns
  ADD COLUMN door_settings jsonb NOT NULL DEFAULT '{"mode":"illustrated","genre":null,"illustration":"hearth","lightColor":"#ffc87e","lightIntensity":100}',
  ADD COLUMN door_version integer NOT NULL DEFAULT 1 CHECK (door_version > 0);
--> statement-breakpoint
-- Freeze the appearance of existing campaign doors at migration time.
CREATE FUNCTION pg_temp.legacy_campaign_door(value text) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  hash bigint := 0;
  painting integer;
BEGIN
  FOR i IN 1..length(value) LOOP
    hash := (hash * 31 + ascii(substr(value, i, 1))) % 4294967296;
  END LOOP;
  painting := (hash % 6)::integer + 1;
  RETURN jsonb_build_object('mode','illustrated','genre',NULL,
    'illustration',(ARRAY['hearth','gothic','victorian','orbital','neon','salvage'])[painting],
    'lightColor',(ARRAY['#ffc87e','#ca98f8','#f9d99d','#a7edf2','#fa9ac6','#ffd794'])[painting],
    'lightIntensity',100);
END;
$$;
--> statement-breakpoint
UPDATE campaigns SET door_settings = pg_temp.legacy_campaign_door(id::text);
--> statement-breakpoint
CREATE TABLE campaign_door_images (
  campaign_id uuid PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
  image bytea NOT NULL CHECK (octet_length(image) BETWEEN 1 AND 120000)
);
