CREATE TABLE map_media_blobs (
  sha256 text PRIMARY KEY,
  bytes bytea NOT NULL,
  CONSTRAINT map_media_blob_digest CHECK (sha256 = encode(sha256(bytes), 'hex')),
  CONSTRAINT map_media_blob_size CHECK (octet_length(bytes) BETWEEN 20 AND 98304)
);
--> statement-breakpoint
CREATE TABLE map_media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES users(id) ON DELETE CASCADE,
  current_version integer NOT NULL DEFAULT 1 CHECK (current_version > 0),
  legacy_key text,
  UNIQUE (owner_id, legacy_key)
);
--> statement-breakpoint
CREATE INDEX map_media_owner_idx ON map_media_assets(owner_id);
--> statement-breakpoint
CREATE TABLE map_media_versions (
  asset_id uuid NOT NULL REFERENCES map_media_assets(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  metadata jsonb NOT NULL,
  top text NOT NULL REFERENCES map_media_blobs(sha256),
  dimetric text REFERENCES map_media_blobs(sha256),
  thumbnail text NOT NULL REFERENCES map_media_blobs(sha256),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (asset_id, version)
);
--> statement-breakpoint
CREATE TABLE map_media_activity (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES map_media_assets(id) ON DELETE CASCADE,
  favorite boolean NOT NULL DEFAULT false,
  used_at timestamptz,
  PRIMARY KEY (user_id, asset_id)
);
