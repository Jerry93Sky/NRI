CREATE TABLE dnd_concentration (
  character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  activation_id uuid NOT NULL REFERENCES rule_runs(id) ON DELETE CASCADE,
  spell_id varchar(48) NOT NULL
);
--> statement-breakpoint
CREATE TABLE dnd_concentration_checks (
  damage_run_id uuid PRIMARY KEY REFERENCES rule_runs(id) ON DELETE CASCADE,
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  activation_id uuid NOT NULL REFERENCES rule_runs(id) ON DELETE CASCADE,
  difficulty integer NOT NULL CHECK (difficulty >= 10),
  damage integer NOT NULL CHECK (damage > 0),
  status varchar(12) NOT NULL CHECK (status IN ('pending', 'passed', 'failed', 'cancelled')),
  roll integer CHECK (roll BETWEEN 1 AND 20),
  total integer
);
--> statement-breakpoint
CREATE INDEX dnd_concentration_checks_character_idx ON dnd_concentration_checks(character_id, activation_id, status);
