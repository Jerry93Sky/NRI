CREATE TABLE item_instances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  holder_kind varchar(12) NOT NULL CHECK (holder_kind IN ('CHARACTER','CHEST','MERCHANT')),
  holder_id uuid NOT NULL,
  definition_id uuid NOT NULL,
  definition_revision integer NOT NULL CHECK (definition_revision > 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  parent_id uuid,
  equipped_slot varchar(64),
  charges integer CHECK (charges >= 0),
  durability integer CHECK (durability >= 0),
  properties jsonb NOT NULL DEFAULT '{}',
  origin_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id,id),
  FOREIGN KEY (campaign_id,parent_id) REFERENCES item_instances(campaign_id,id) DEFERRABLE INITIALLY DEFERRED,
  CHECK (parent_id IS DISTINCT FROM id),
  CHECK (equipped_slot IS NULL OR (holder_kind = 'CHARACTER' AND parent_id IS NULL AND quantity = 1))
);
--> statement-breakpoint
CREATE INDEX item_inventory_holder ON item_instances(campaign_id,holder_kind,holder_id);
--> statement-breakpoint
CREATE UNIQUE INDEX item_equipment_slot ON item_instances(campaign_id,holder_id,equipped_slot) WHERE equipped_slot IS NOT NULL;
--> statement-breakpoint
CREATE TABLE item_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES users(id),
  action varchar(24) NOT NULL,
  instance_id uuid NOT NULL,
  origin_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  source_kind varchar(12),
  source_id uuid,
  destination_kind varchar(12),
  destination_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX item_history_instance ON item_transactions(campaign_id,instance_id,created_at);
