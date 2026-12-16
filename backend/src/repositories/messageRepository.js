import pool from '../utils/db.js';

const MESSAGE_COLUMNS = `m.comment_id AS message_id, m.intervention_id, m.user_id, u.name AS author_name, u.role AS author_role,
    m.system_event, m.content, m.photo_url, m.created_at`;

export async function create({ interventionId, userId = null, content = null, photoUrl = null, systemEvent = null, writableStates = null }, runner = pool) {
    const result = await runner.query(
        `WITH m AS (
            INSERT INTO intervention_comment (intervention_id, user_id, content, photo_url, system_event)
            SELECT i.intervention_id, $2, $3, $4, $5
            FROM intervention i
            WHERE i.intervention_id = $1 AND ($6::intervention_state[] IS NULL OR i.state = ANY($6::intervention_state[]))
            RETURNING comment_id, intervention_id, user_id, content, photo_url, system_event, created_at
        )
        SELECT ${MESSAGE_COLUMNS}
        FROM m
        LEFT JOIN "user" u ON u.user_id = m.user_id`,
        [interventionId, userId, content, photoUrl, systemEvent, writableStates]
    );
    return result.rows[0] ?? null;
}

export async function findByInterventionId(interventionId, { before, limit }, runner = pool) {
    const result = await runner.query(
        `SELECT * FROM (
            SELECT ${MESSAGE_COLUMNS}
            FROM intervention_comment m
            LEFT JOIN "user" u ON u.user_id = m.user_id
            WHERE m.intervention_id = $1 AND ($2::integer IS NULL OR m.comment_id < $2)
            ORDER BY m.comment_id DESC
            LIMIT $3
        ) page
        ORDER BY message_id ASC`,
        [interventionId, before ?? null, limit]
    );
    return result.rows;
}

export async function removeByClientId(clientId, runner = pool) {
    await runner.query(
        `DELETE FROM intervention_comment
         WHERE intervention_id IN (SELECT intervention_id FROM intervention WHERE client_id = $1)`,
        [clientId]
    );
}