ALTER TABLE scene_objects DROP CONSTRAINT scene_objects_kind_check;
--> statement-breakpoint
ALTER TABLE scene_objects ADD CONSTRAINT scene_objects_kind_check CHECK (kind IN
  ('IMAGE','LINE','FREEHAND','RECTANGLE','ELLIPSE','TEXT','AREA_CIRCLE','AREA_SQUARE','AREA_RECTANGLE','AREA_CONE','AREA_LINE'));

--> statement-breakpoint
ALTER TABLE tokens ADD COLUMN marker varchar(24) NOT NULL DEFAULT '',
  ADD COLUMN aura_radius double precision NOT NULL DEFAULT 0 CHECK (aura_radius BETWEEN 0 AND 32);
