CREATE TABLE item_exchange_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  object_id uuid NOT NULL UNIQUE REFERENCES scene_objects(id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  kind text NOT NULL CHECK (kind IN ('CHEST','MERCHANT')),
  access text NOT NULL DEFAULT 'CLOSED' CHECK (access IN ('CLOSED','PARTY','GRANTED')),
  granted uuid[] NOT NULL DEFAULT '{}',
  reach integer NOT NULL DEFAULT 2 CHECK (reach BETWEEN 1 AND 32),
  version integer NOT NULL DEFAULT 1 CHECK(version>0),
  treasury jsonb NOT NULL DEFAULT '{}'
);
--> statement-breakpoint
CREATE INDEX item_exchange_sites_campaign_idx ON item_exchange_sites(campaign_id);
--> statement-breakpoint
CREATE TABLE item_exchange_contacts (
  character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE item_exchange_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  a uuid NOT NULL REFERENCES characters(id),
  b uuid NOT NULL REFERENCES characters(id),
  owner_a uuid NOT NULL REFERENCES users(id), owner_b uuid NOT NULL REFERENCES users(id),
  name_a text NOT NULL, name_b text NOT NULL,
  offer_a jsonb NOT NULL DEFAULT '[]', offer_b jsonb NOT NULL DEFAULT '[]',
  accepted_a boolean NOT NULL DEFAULT false, accepted_b boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','COMPLETED','CANCELLED')),
  version integer NOT NULL DEFAULT 1 CHECK(version>0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (a<>b AND owner_a<>owner_b)
);
--> statement-breakpoint
CREATE INDEX item_exchange_trades_party_a_idx ON item_exchange_trades(campaign_id,a,updated_at DESC);
--> statement-breakpoint
CREATE INDEX item_exchange_trades_party_b_idx ON item_exchange_trades(campaign_id,b,updated_at DESC);
