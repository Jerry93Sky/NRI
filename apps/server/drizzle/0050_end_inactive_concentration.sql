WITH ended AS (
  DELETE FROM dnd_concentration AS concentration
  USING characters AS sheet
  WHERE sheet.id = concentration.character_id
    AND (sheet.archived_at IS NOT NULL OR sheet.values -> 'hit-points' = '0'::jsonb)
  RETURNING concentration.character_id, concentration.activation_id
)
UPDATE dnd_concentration_checks AS check_row
SET status = 'cancelled'
FROM ended
WHERE check_row.character_id = ended.character_id
  AND check_row.activation_id = ended.activation_id
  AND check_row.status = 'pending';
