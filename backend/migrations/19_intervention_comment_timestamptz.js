export async function up(pgm) {
  pgm.sql(`ALTER TABLE intervention_comment ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'Europe/Paris'`)
  pgm.sql(`DROP INDEX IF EXISTS idx_intervention_comment_int_id`)
  pgm.sql(`CREATE INDEX idx_intervention_comment_int_comment ON intervention_comment(intervention_id, comment_id)`)
}

export async function down(pgm) {
  pgm.sql(`DROP INDEX IF EXISTS idx_intervention_comment_int_comment`)
  pgm.sql(`CREATE INDEX idx_intervention_comment_int_id ON intervention_comment(intervention_id)`)
  pgm.sql(`ALTER TABLE intervention_comment ALTER COLUMN created_at TYPE TIMESTAMP USING created_at AT TIME ZONE 'Europe/Paris'`)
}