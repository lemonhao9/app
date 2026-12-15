export async function up(pgm) {
  pgm.sql(`ALTER TABLE intervention_comment ADD COLUMN system_event VARCHAR(50)`)
  pgm.sql(`ALTER TABLE intervention_comment ALTER COLUMN user_id DROP NOT NULL`)
  pgm.sql(`ALTER TABLE intervention_comment ADD CONSTRAINT chk_comment_author_or_system CHECK ((user_id IS NULL) = (system_event IS NOT NULL))`)
}

export async function down(pgm) {
  pgm.sql(`DELETE FROM intervention_comment WHERE user_id IS NULL`)
  pgm.sql(`ALTER TABLE intervention_comment DROP CONSTRAINT chk_comment_author_or_system`)
  pgm.sql(`ALTER TABLE intervention_comment ALTER COLUMN user_id SET NOT NULL`)
  pgm.sql(`ALTER TABLE intervention_comment DROP COLUMN system_event`)
}