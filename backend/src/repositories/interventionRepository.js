import pool from '../utils/db.js';
import { APP_TIMEZONE } from '../utils/slotPlanning.js';

export async function create({ bikeId, slotId, technicianId, clientId, address, totalPrice, feePrice }, runner = pool) {
    const result = await runner.query(
        `INSERT INTO intervention (bike_id, slot_id, technician_id, client_id, address_id, total_price, fee_price,
                                   address_name, address_city, address_postal_code, address_latitude, address_longitude, zone_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING intervention_id, state, total_price, is_paid, bike_id, slot_id, technician_id, client_id, address_id, zone_id`,
        [bikeId, slotId, technicianId, clientId, address.address_id, totalPrice, feePrice,
            address.address_name, address.city, address.postal_code, address.latitude, address.longitude, address.zone_id]
    );
    return result.rows[0];
}

export async function addProduct(interventionId, productId, unitPrice, runner = pool) {
    await runner.query(
        `INSERT INTO ajouter (intervention_id, product_id, unit_price) VALUES ($1, $2, $3)`,
        [interventionId, productId, unitPrice]
    );
}


export async function addPhoto(interventionId, url, runner = pool) {
    const result = await runner.query(
        `INSERT INTO intervention_photo (intervention_id, url) VALUES ($1, $2)
         RETURNING photo_id, intervention_id, url, created_at`,
        [interventionId, url]
    );
    return result.rows[0];
}

export async function findById(interventionId, runner = pool) {
    const result = await runner.query(
        `SELECT intervention_id, state, total_price, is_paid, bike_id, slot_id, technician_id, client_id, address_id, zone_id
            FROM intervention WHERE intervention_id = $1`,
        [interventionId]
    );
    return result.rows[0] ?? null;
}

export async function cancel(interventionId, allowedStates, { minNoticeHours = null } = {}, runner = pool) {
    const result = await runner.query(
        `UPDATE intervention i SET state = 'annulée'
         WHERE i.intervention_id = $1 AND i.state = ANY($2::intervention_state[])
           AND ($3::integer IS NULL OR EXISTS (
               SELECT 1 FROM slot s
               WHERE s.slot_id = i.slot_id
                 AND (s.day + s.start_at) AT TIME ZONE $4::text > now() + make_interval(hours => $3::integer)
           ))
         RETURNING i.intervention_id, i.state, i.total_price, i.is_paid, i.bike_id, i.slot_id, i.technician_id, i.client_id, i.address_id`,
        [interventionId, allowedStates, minNoticeHours, APP_TIMEZONE]
    );
    return result.rows[0] ?? null;
}

export async function updateState(interventionId, state, fromState, runner = pool) {
    const result = await runner.query(
        `UPDATE intervention SET state = $2 WHERE intervention_id = $1 AND state = $3
         RETURNING intervention_id, state, total_price, is_paid, bike_id, slot_id, technician_id, client_id, address_id`,
        [interventionId, state, fromState]
    );
    return result.rows[0] ?? null;
}

export async function complete(interventionId, { totalPrice, isPaid }, runner = pool) {
    const result = await runner.query(
        `UPDATE intervention SET state = 'terminée', total_price = $2, is_paid = $3
         WHERE intervention_id = $1 AND state = 'en cours'
         RETURNING intervention_id, state, total_price, is_paid, bike_id, slot_id, technician_id, client_id, address_id`,
        [interventionId, totalPrice, isPaid]
    );
    return result.rows[0] ?? null;
}

export async function findByClientId(clientId, { sort, limit, offset, cancelNoticeHours }, runner = pool) {
    const dir = sort === 'asc' ? 'ASC' : 'DESC';
    const result = await runner.query(
        `SELECT
            i.intervention_id, i.state, i.total_price, i.is_paid,
            b.brand AS bike_brand, b.model AS bike_model, b.bike_type,
            f.name_fee, f.duration,
            s.day, s.start_at, s.ended_at,
            z.zone_id, z.name AS zone_name, z.color AS zone_color, z.geojson,
            t.name AS technician_name,
            i.address_name, i.address_city AS city, i.address_latitude AS latitude, i.address_longitude AS longitude,
            CASE WHEN i.state = 'prochainement'
                THEN (s.day + s.start_at) AT TIME ZONE $4::text - make_interval(hours => $5::integer)
            END AS cancel_deadline
        FROM intervention i
        LEFT JOIN bike b ON b.bike_id = i.bike_id
        JOIN slot s ON s.slot_id = i.slot_id
        JOIN zone z ON z.zone_id = i.zone_id
        JOIN fee f ON f.fee_id = s.fee_id
        LEFT JOIN "user" t ON t.user_id = i.technician_id
        WHERE i.client_id = $1
        ORDER BY s.day ${dir}, s.start_at ${dir}
        LIMIT $2 OFFSET $3`,
        [clientId, limit + 1, offset, APP_TIMEZONE, cancelNoticeHours]
    );
    return result.rows;
}

export async function findByTechnicianToday(technicianId, runner = pool) {
    const result = await runner.query(
        `SELECT
            i.intervention_id, i.state, i.total_price, i.is_paid,
            b.brand AS bike_brand, b.model AS bike_model, b.bike_type,
            f.name_fee, f.duration,
            s.day, s.start_at, s.ended_at,
            z.zone_id, z.name AS zone_name, z.color AS zone_color, z.geojson,
            i.address_name, i.address_city AS city, i.address_latitude AS latitude, i.address_longitude AS longitude
        FROM intervention i
        LEFT JOIN bike b ON b.bike_id = i.bike_id
        JOIN slot s ON s.slot_id = i.slot_id
        JOIN zone z ON z.zone_id = i.zone_id
        JOIN fee f ON f.fee_id = s.fee_id
        WHERE i.technician_id = $1 AND s.day = CURRENT_DATE AND i.state != 'annulée'
        ORDER BY s.start_at ASC`,
        [technicianId]
    );
    return result.rows;
}

export async function findDetailById(interventionId, runner = pool) {
    const result = await runner.query(
        `SELECT
            i.intervention_id, i.state, i.total_price, i.is_paid,
            b.brand AS bike_brand, b.model AS bike_model, b.bike_type, b.year AS bike_year, b.is_electric,
            f.fee_id, f.name_fee, i.fee_price AS price_fee, f.duration,            s.day, s.start_at, s.ended_at,
            z.zone_id, z.name AS zone_name,
            i.address_name, i.address_city AS city, i.address_postal_code AS postal_code, i.address_latitude AS latitude, i.address_longitude AS longitude,
            c.name AS client_name, c.phone AS client_phone, c.email AS client_email,
            t.name AS technician_name, t.phone AS technician_phone, t.email AS technician_email
        FROM intervention i
        LEFT JOIN bike b ON b.bike_id = i.bike_id
        JOIN slot s ON s.slot_id = i.slot_id
        JOIN zone z ON z.zone_id = i.zone_id
        JOIN fee f ON f.fee_id = s.fee_id
        JOIN "user" c ON c.user_id = i.client_id
        LEFT JOIN "user" t ON t.user_id = i.technician_id
        WHERE i.intervention_id = $1`,
        [interventionId]
    );
    return result.rows[0] ?? null;
}



export async function findProductsByInterventionId(interventionId, runner = pool) {
    const result = await runner.query(
        `SELECT ap.product_id, ap.name, ap.category, aj.unit_price AS price, aj.quantity
        FROM ajouter aj
        JOIN additional_product ap ON ap.product_id = aj.product_id
        WHERE aj.intervention_id = $1
        ORDER BY ap.category, ap.name`,
        [interventionId]
    );
    return result.rows;
}

export async function findPhotosByInterventionId(interventionId, runner = pool) {
    const result = await runner.query(
        `SELECT photo_id, url, created_at
        FROM intervention_photo
        WHERE intervention_id = $1
        ORDER BY created_at ASC`,
        [interventionId]
    );
    return result.rows;
}

export async function findByTechnicianId(technicianId, { date, zoneId, clientId, sort, limit, offset }, runner = pool) {
    const dir = sort === 'asc' ? 'ASC' : 'DESC';
    const conditions = ['i.technician_id = $1', 's.day < CURRENT_DATE'];
    const params = [technicianId];

    if (date) {
        params.push(date);
        conditions.push(`s.day = $${params.length}`);
    }
    if (zoneId) {
        params.push(zoneId);
        conditions.push(`z.zone_id = $${params.length}`);
    }
    if (clientId) {
        params.push(clientId);
        conditions.push(`i.client_id = $${params.length}`);
    }

    params.push(limit + 1, offset);
    const result = await runner.query(
        `SELECT
            i.intervention_id, i.state, i.total_price, i.is_paid,
            b.brand AS bike_brand, b.model AS bike_model, b.bike_type,
            f.name_fee, f.duration,
            s.day, s.start_at, s.ended_at,
            z.zone_id, z.name AS zone_name,
            c.user_id AS client_id, c.name AS client_name,
            i.address_name, i.address_city AS city
        FROM intervention i
        LEFT JOIN bike b ON b.bike_id = i.bike_id
        JOIN slot s ON s.slot_id = i.slot_id
        JOIN zone z ON z.zone_id = i.zone_id
        JOIN fee f ON f.fee_id = s.fee_id
        JOIN "user" c ON c.user_id = i.client_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY s.day ${dir}, s.start_at ${dir}
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
    );
    return result.rows;
}


export async function findAll({ date, startAt, zoneId, clientId, bikeId, feeId, sort, limit, offset }, runner = pool) {
    const dir = sort === 'asc' ? 'ASC' : 'DESC';
    const conditions = [];
    const params = [];

    if (date) {
        params.push(date);
        conditions.push(`s.day = $${params.length}`);
    }
    if (startAt) {
        params.push(startAt);
        conditions.push(`s.start_at = $${params.length}`);
    }
    if (zoneId) {
        params.push(zoneId);
        conditions.push(`z.zone_id = $${params.length}`);
    }
    if (clientId) {
        params.push(clientId);
        conditions.push(`i.client_id = $${params.length}`);
    }
    if (bikeId) {
        params.push(bikeId);
        conditions.push(`i.bike_id = $${params.length}`);
    }
    if (feeId) {
        params.push(feeId);
        conditions.push(`s.fee_id = $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit + 1, offset);
    const result = await runner.query(
        `         SELECT
             i.intervention_id, i.state, i.total_price, i.is_paid,
            b.bike_id, b.brand AS bike_brand, b.model AS bike_model, b.bike_type,
            f.fee_id, f.name_fee, f.duration,
             s.day, s.start_at, s.ended_at,
             z.zone_id, z.name AS zone_name,
             c.user_id AS client_id, c.name AS client_name,
             t.user_id AS technician_id, t.name AS technician_name,
             i.address_name, i.address_city AS city

        FROM intervention i
        LEFT JOIN bike b ON b.bike_id = i.bike_id
        JOIN slot s ON s.slot_id = i.slot_id
        JOIN zone z ON z.zone_id = i.zone_id
        JOIN fee f ON f.fee_id = s.fee_id
        JOIN "user" c ON c.user_id = i.client_id
        LEFT JOIN "user" t ON t.user_id = i.technician_id
        ${where}
        ORDER BY s.day ${dir}, s.start_at ${dir}
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
    );
    return result.rows;
}

export async function reassign(interventionId, { slotId, technicianId }, runner = pool) {
    const result = await runner.query(
        `UPDATE intervention SET slot_id = $2, technician_id = $3 WHERE intervention_id = $1
         RETURNING intervention_id, state, total_price, is_paid, bike_id, slot_id, technician_id, client_id, address_id`,
        [interventionId, slotId, technicianId]
    );
    return result.rows[0];
}

export async function cancelActiveByClientId(clientId, runner = pool) {
    const result = await runner.query(
        `UPDATE intervention SET state = 'annulée'
         WHERE client_id = $1 AND state = 'prochainement'
         RETURNING intervention_id`,
        [clientId]
    );
    return result.rows;
}

export async function removePhotosByClientId(clientId, runner = pool) {
    const result = await runner.query(
        `DELETE FROM intervention_photo
         WHERE intervention_id IN (SELECT intervention_id FROM intervention WHERE client_id = $1)
         RETURNING url`,
        [clientId]
    );
    return result.rows.map(row => row.url);
}

export async function countInProgressByClientId(clientId, runner = pool) {
    const result = await runner.query(
        `SELECT COUNT(*) FROM intervention WHERE client_id = $1 AND state = 'en cours'`,
        [clientId]
    );
    return Number(result.rows[0].count);
}

export async function countActiveByUserId(userId, runner = pool) {
    const result = await runner.query(
        `SELECT COUNT(*) FROM intervention
         WHERE (client_id = $1 OR technician_id = $1)
           AND state IN ('prochainement', 'en cours')`,
        [userId]
    );
    return Number(result.rows[0].count);
}

export async function anonymizeAddressesByClientId(clientId, runner = pool) {
    await runner.query(
        `UPDATE intervention
         SET address_name = 'Adresse supprimée', address_latitude = NULL, address_longitude = NULL
         WHERE client_id = $1`,
        [clientId]
    );
}

export async function findForPlanning({ start, end, technicianId, zoneId }, runner = pool) {
    const params = [start, end];
    const conditions = ['s.day >= $1', 's.day < $2', "i.state != 'annulée'"];
    if (technicianId) {
        params.push(technicianId);
        conditions.push(`i.technician_id = $${params.length}`);
    }
    if (zoneId) {
        params.push(zoneId);
        conditions.push(`i.zone_id = $${params.length}`);
    }
    const result = await runner.query(
        `SELECT
            i.intervention_id, i.state,
            to_char(s.day + s.start_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS start,
            to_char(s.day + s.ended_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS "end",
            f.name_fee,
            z.zone_id, z.name AS zone_name,
            c.name AS client_name,
            t.user_id AS technician_id, t.name AS technician_name,
            i.address_city AS city
         FROM intervention i
         JOIN slot s ON s.slot_id = i.slot_id
         JOIN zone z ON z.zone_id = i.zone_id
         JOIN fee f ON f.fee_id = s.fee_id
         JOIN "user" c ON c.user_id = i.client_id
         LEFT JOIN "user" t ON t.user_id = i.technician_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY s.day, s.start_at`,
        params
    );
    return result.rows;
}
