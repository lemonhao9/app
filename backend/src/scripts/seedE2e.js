import bcrypt from 'bcryptjs';
import pool from '../utils/db.js';
import { syncSlots } from '../services/slotGenerationService.js';
import { todayInTimezone, addDays, weekdayOf, timeToMinutes, minutesToTime } from '../utils/slotPlanning.js';

const E2E_PASSWORD = 'E2e-motdepasse-1';

const ADDRESS = { label: '10 Rue de la République 69002 Lyon', city: 'Lyon', postcode: '69002', longitude: 4.8357, latitude: 45.764 };

const ZONE_GEOJSON = {
    type: 'Feature',
    properties: {},
    geometry: {
        type: 'Polygon',
        coordinates: [[[4.80, 45.73], [4.87, 45.73], [4.87, 45.79], [4.80, 45.79], [4.80, 45.73]]],
    },
};

const WORKING_WEEKDAYS = [1, 2, 3, 4, 5, 6];

function nextWorkingDays(from, count) {
    const days = [];
    let day = from;
    while (days.length < count) {
        day = addDays(day, 1);
        if (WORKING_WEEKDAYS.includes(weekdayOf(day))) days.push(day);
    }
    return days;
}

function assertE2eDatabase() {
    const databaseName = new URL(process.env.DATABASE_URL ?? 'postgres://localhost/').pathname.slice(1);
    if (!databaseName.endsWith('_e2e')) {
        throw new Error(`Refusé : la base « ${databaseName} » ne se termine pas par _e2e. Ce script vide toutes les données.`);
    }
}

async function insertUser(client, { email, name, role, passwordHash }) {
    const { rows } = await client.query(
        `INSERT INTO "user" (email, password_hash, name, role) VALUES ($1, $2, $3, $4) RETURNING user_id`,
        [email, passwordHash, name, role]
    );
    return rows[0].user_id;
}

async function insertAddress(client, userId, zoneId) {
    const { rows } = await client.query(
        `INSERT INTO address (address_name, city, postal_code, longitude, latitude, is_default, zone_id, user_id)
         VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7) RETURNING address_id`,
        [ADDRESS.label, ADDRESS.city, ADDRESS.postcode, ADDRESS.longitude, ADDRESS.latitude, zoneId, userId]
    );
    return rows[0].address_id;
}

async function insertBike(client, userId, model) {
    const { rows } = await client.query(
        `INSERT INTO bike (brand, model, bike_type, user_id) VALUES ('Seed', $1, 'Ville', $2) RETURNING bike_id`,
        [model, userId]
    );
    return rows[0].bike_id;
}

async function insertIntervention(client, { slot, clientId, bikeId, addressId, zoneId }) {
    await client.query(
        `INSERT INTO intervention (state, bike_id, slot_id, technician_id, client_id, address_id, total_price, fee_price,
                                   address_name, address_city, address_postal_code, address_latitude, address_longitude, zone_id)
         VALUES ('prochainement', $1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11, $12)`,
        [bikeId, slot.slot_id, slot.technician_id, clientId, addressId, slot.price_fee,
            ADDRESS.label, ADDRESS.city, ADDRESS.postcode, ADDRESS.latitude, ADDRESS.longitude, zoneId]
    );
}

async function findFirstSlot(client, technicianId, day) {
    const { rows } = await client.query(
        `SELECT s.slot_id, s.technician_id, f.price_fee
         FROM slot s JOIN fee f ON f.fee_id = s.fee_id
         WHERE s.technician_id = $1 AND s.day = $2
         ORDER BY s.start_at LIMIT 1`,
        [technicianId, day]
    );
    if (!rows[0]) throw new Error(`Aucun créneau généré le ${day}`);
    return rows[0];
}

async function seed() {
    assertE2eDatabase();
    const passwordHash = await bcrypt.hash(E2E_PASSWORD, 10);
    const today = todayInTimezone();
    const client = await pool.connect();
    let ids;
    try {
        await client.query('BEGIN');
        await client.query('TRUNCATE "user", zone, slot RESTART IDENTITY CASCADE');
        await client.query('UPDATE fee SET is_active = TRUE');
        await client.query('UPDATE additional_product SET is_active = TRUE');

        await insertUser(client, { email: 'admin@e2e.test', name: 'Admin E2E', role: 'admin', passwordHash });
        const technicianId = await insertUser(client, { email: 'technicien@e2e.test', name: 'Technicien E2E', role: 'technician', passwordHash });
        const agendaClientId = await insertUser(client, { email: 'client.agenda@e2e.test', name: 'Client Agenda', role: 'client', passwordHash });
        const reassignClientId = await insertUser(client, { email: 'client.reassignation@e2e.test', name: 'Client Réassignation', role: 'client', passwordHash });
        const deactivateClientId = await insertUser(client, { email: 'client.desactiver@e2e.test', name: 'Client À désactiver', role: 'client', passwordHash });

        const { rows: [zone] } = await client.query(
            `INSERT INTO zone (name, color, latitude, longitude, geojson) VALUES ('Zone E2E', '#2563eb', $1, $2, $3) RETURNING zone_id`,
            [ADDRESS.latitude, ADDRESS.longitude, ZONE_GEOJSON]
        );
        await client.query('INSERT INTO positionner (zone_id, user_id) VALUES ($1, $2)', [zone.zone_id, technicianId]);

        const agendaAddressId = await insertAddress(client, agendaClientId, zone.zone_id);
        const reassignAddressId = await insertAddress(client, reassignClientId, zone.zone_id);
        await insertAddress(client, deactivateClientId, zone.zone_id);
        const agendaBikeId = await insertBike(client, agendaClientId, 'Agenda');
        const reassignBikeId = await insertBike(client, reassignClientId, 'Réassignation');

        const { rows: [fee] } = await client.query('SELECT fee_id, duration, price_fee FROM fee ORDER BY fee_id LIMIT 1');
        const start = timeToMinutes('07:00:00');
        const { rows: [todaySlot] } = await client.query(
            `INSERT INTO slot (day, start_at, ended_at, fee_id, technician_id) VALUES ($1, $2, $3, $4, $5) RETURNING slot_id, technician_id`,
            [today, minutesToTime(start), minutesToTime(start + fee.duration), fee.fee_id, technicianId]
        );
        await insertIntervention(client, {
            slot: { ...todaySlot, price_fee: fee.price_fee },
            clientId: agendaClientId, bikeId: agendaBikeId, addressId: agendaAddressId, zoneId: zone.zone_id,
        });
        await client.query('COMMIT');
        ids = { technicianId, reassignClientId, reassignAddressId, reassignBikeId, zoneId: zone.zone_id };
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }

    const { created } = await syncSlots();

    const [, reassignDay] = nextWorkingDays(today, 2);
    const runner = await pool.connect();
    try {
        const slot = await findFirstSlot(runner, ids.technicianId, reassignDay);
        await insertIntervention(runner, {
            slot, clientId: ids.reassignClientId, bikeId: ids.reassignBikeId, addressId: ids.reassignAddressId, zoneId: ids.zoneId,
        });
    } finally {
        runner.release();
    }
    console.log(`Données e2e prêtes : 5 comptes, 1 zone, ${created} créneaux générés, interventions le ${today} et le ${reassignDay}.`);
}

seed()
    .then(() => pool.end())
    .catch(async (err) => {
        console.error(err.message);
        await pool.end();
        process.exit(1);
    });