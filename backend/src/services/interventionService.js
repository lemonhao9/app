import { getClient } from '../utils/db.js';
import { getIO, removeUserFromRoom } from '../utils/socket.js';
import * as interventionRepository from '../repositories/interventionRepository.js';
import * as slotRepository from '../repositories/slotRepository.js';
import * as bikeRepository from '../repositories/bikeRepository.js';
import * as addressRepository from '../repositories/addressRepository.js';
import * as zoneRepository from '../repositories/zoneRepository.js';
import * as feesRepository from '../repositories/feesRepository.js';
import * as productsRepository from '../repositories/productsRepository.js';
import * as messageRepository from '../repositories/messageRepository.js';
import * as companyRepository from '../repositories/companyRepository.js';
import { broadcastMessage, reassignmentMessage } from './messageService.js';

export const CLIENT_CANCEL_NOTICE_HOURS = 2;

function stateChangedError() {
    const err = new Error("L'état de cette intervention vient de changer, rechargez la page");
    err.status = 409;
    return err;
}

async function tooLateToCancelError() {
    const company = await companyRepository.find();
    const contact = company?.email ? `contactez-nous par e-mail à ${company.email}` : 'contactez-nous par e-mail';
    const err = new Error(`L'annulation en ligne n'est plus possible à moins de ${CLIENT_CANCEL_NOTICE_HOURS} heures du début du rendez-vous : ${contact}.`);
    err.status = 409;
    return err;
}


function bookingConflictError(err) {
    if (err.code === '23505') {
        const conflict = new Error("Ce créneau vient d'être réservé par quelqu'un d'autre, merci d'en choisir un autre.");
        conflict.status = 409;
        return conflict;
    }
    if (err.code === '23503') {
        const conflict = new Error("Ce créneau n'est plus disponible, merci d'en choisir un autre.");
        conflict.status = 409;
        return conflict;
    }
    return err;
}

export async function createIntervention(clientId, { bike_id, slot_id, address_id, product_ids }) {
    const slot = await slotRepository.findBookableInfo(slot_id);
    if (!slot) {
        const err = new Error('Créneau introuvable');
        err.status = 404;
        throw err;
    }
    if (!slot.bookable) {
        const err = new Error("Ce créneau n'est plus disponible (déjà réservé, ou à moins de 2h)");
        err.status = 409;
        throw err;
    }

    const bike = await bikeRepository.findById(bike_id);
    if (!bike || bike.user_id !== clientId) {
        const err = new Error('Vélo introuvable');
        err.status = 404;
        throw err;
    }

    const address = await addressRepository.findById(address_id);
    if (!address || address.user_id !== clientId) {
        const err = new Error('Adresse introuvable');
        err.status = 404;
        throw err;
    }
    if (!address.zone_id) {
        const err = new Error("Cette adresse n'est dans aucune zone desservie");
        err.status = 409;
        throw err;
    }
    const covered = await zoneRepository.isTechnicianInActiveZone(address.zone_id, slot.technician_id);
    if (!covered) {
        const err = new Error("Ce créneau n'est pas proposé dans la zone de l'adresse sélectionnée");
        err.status = 409;
        throw err;
    }

    const fee = await feesRepository.findById(slot.fee_id);
    if (!fee.is_active) {
        const err = new Error("Le forfait choisi n'est plus proposé");
        err.status = 409;
        err.appCode = 'FEE_INACTIVE';
        throw err;
    }
    const products = product_ids.length ? await productsRepository.findByIds(product_ids) : [];
    if (products.length !== product_ids.length) {
        const err = new Error('Un ou plusieurs produits sélectionnés sont introuvables ou indisponibles');
        err.status = 400;
        throw err;
    }

    const totalPrice = products.reduce((sum, p) => sum + parseFloat(p.price), parseFloat(fee.price_fee));

    const client = await getClient();
    let intervention;
    try {
        await client.query('BEGIN');
        intervention = await interventionRepository.create({
            bikeId: bike_id,
            slotId: slot_id,
            technicianId: slot.technician_id,
            clientId,
            address,
            totalPrice,
            feePrice: fee.price_fee,
        }, client);
        for (const product of products) {
            await interventionRepository.addProduct(intervention.intervention_id, product.product_id, product.price, client);
        }

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw bookingConflictError(err);
    } finally {
        client.release();
    }

    return intervention;
}

export async function addPhotos(userId, role, interventionId, files) {
    const intervention = await interventionRepository.findById(interventionId);
    if (!intervention) {
        const err = new Error('Intervention introuvable');
        err.status = 404;
        throw err;
    }
    if (role === 'client' && intervention.client_id !== userId) {
        const err = new Error('Intervention introuvable');
        err.status = 404;
        throw err;
    }
    if (role === 'technician' && intervention.technician_id !== userId) {
        const err = new Error('Intervention introuvable');
        err.status = 404;
        throw err;
    }
    const allowedStates = role === 'client' ? ['prochainement', 'en cours'] : ['en cours'];
    if (!allowedStates.includes(intervention.state)) {
        const err = new Error("L'ajout de photo n'est plus possible sur cette intervention");
        err.status = 409;
        throw err;
    }
    const client = await getClient();
    try {
        await client.query('BEGIN');
        const photos = [];
        const messages = [];
        for (const file of files) {
            const url = `/uploads/${file.filename}`;
            photos.push(await interventionRepository.addPhoto(interventionId, url, client));
            messages.push(await messageRepository.create({ interventionId, userId, photoUrl: url }, client));
        }
        await client.query('COMMIT');
        for (const message of messages) broadcastMessage(message);
        return photos;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

export async function cancelIntervention(userId, role, interventionId) {
    const intervention = await interventionRepository.findById(interventionId);
    if (!intervention) {
        const err = new Error('Intervention introuvable');
        err.status = 404;
        throw err;
    }
    if (role === 'client' && intervention.client_id !== userId) {
        const err = new Error('Intervention introuvable');
        err.status = 404;
        throw err;
    }
    if (role === 'technician' && intervention.technician_id !== userId) {
        const err = new Error('Intervention introuvable');
        err.status = 404;
        throw err;
    }
    const allowedStates = ['technician', 'admin'].includes(role) ? ['prochainement', 'en cours'] : ['prochainement'];
    if (!allowedStates.includes(intervention.state)) {
        const err = new Error('Cette intervention ne peut plus être annulée');
        err.status = 409;
        throw err;
    }
    const minNoticeHours = role === 'client' ? CLIENT_CANCEL_NOTICE_HOURS : null;
    const cancelled = await interventionRepository.cancel(interventionId, allowedStates, { minNoticeHours });
    if (!cancelled) {
        const current = minNoticeHours ? await interventionRepository.findById(interventionId) : null;
        if (current && allowedStates.includes(current.state)) throw await tooLateToCancelError();
        throw stateChangedError();
    }
    if (['technician', 'admin'].includes(role)) {
        getIO()?.to(`intervention:${interventionId}`).emit('message:new', {
            user_id: userId,
            intervention_id: interventionId,
            content: role === 'admin' ? "Cette intervention a été annulée par l'administration." : 'Le technicien a annulé cette intervention.',
            photo_url: null,
            created_at: new Date().toISOString(),
        });
    }
    return cancelled;
}

export async function reassignIntervention(interventionId, { slot_id }) {
    const intervention = await interventionRepository.findById(interventionId);
    if (!intervention) {
        const err = new Error('Intervention introuvable');
        err.status = 404;
        throw err;
    }
    const allowedStates = ['prochainement', 'en cours'];
    if (!allowedStates.includes(intervention.state)) {
        const err = new Error('Cette intervention ne peut plus être réassignée');
        err.status = 409;
        throw err;
    }

    const slot = await slotRepository.findBookableInfo(slot_id);
    if (!slot) {
        const err = new Error('Créneau introuvable');
        err.status = 404;
        throw err;
    }
    if (!slot.bookable) {
        const err = new Error("Ce créneau n'est plus disponible (déjà réservé, ou à moins de 2h)");
        err.status = 409;
        throw err;
    }

    const currentSlot = await slotRepository.findById(intervention.slot_id);
    if (currentSlot.fee_id !== slot.fee_id) {
        const err = new Error("Le nouveau créneau ne correspond pas au forfait de l'intervention");
        err.status = 409;
        throw err;
    }

    const covered = await zoneRepository.isTechnicianInActiveZone(intervention.zone_id, slot.technician_id);
    if (!covered) {
        const err = new Error("Le technicien de ce créneau n'intervient pas dans la zone du rendez-vous");
        err.status = 409;
        throw err;
    }

    const client = await getClient();
    let updated;
    let message;
    try {
        await client.query('BEGIN');
        updated = await interventionRepository.reassign(interventionId, { slotId: slot_id, technicianId: slot.technician_id }, client);
        message = await messageRepository.create({ interventionId, ...reassignmentMessage(intervention.technician_id, slot) }, client);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw bookingConflictError(err);
    } finally {
        client.release();
    }
    if (intervention.technician_id && intervention.technician_id !== slot.technician_id) {
        removeUserFromRoom(intervention.technician_id, `intervention:${interventionId}`);
    }
    broadcastMessage(message);
    return updated;
}

export async function startIntervention(technicianId, interventionId) {
    const intervention = await interventionRepository.findById(interventionId);
    if (!intervention || intervention.technician_id !== technicianId) {
        const err = new Error('Intervention introuvable');
        err.status = 404;
        throw err;
    }
    if (intervention.state !== 'prochainement') {
        const err = new Error("Cette intervention ne peut pas être démarrée");
        err.status = 409;
        throw err;
    }
    const started = await interventionRepository.updateState(interventionId, 'en cours', 'prochainement');
    if (!started) throw stateChangedError();
    return started;
}

export async function completeIntervention(technicianId, interventionId, { total_price, is_paid }) {
    const intervention = await interventionRepository.findById(interventionId);
    if (!intervention || intervention.technician_id !== technicianId) {
        const err = new Error('Intervention introuvable');
        err.status = 404;
        throw err;
    }
    if (intervention.state !== 'en cours') {
        const err = new Error("Cette intervention ne peut pas être clôturée");
        err.status = 409;
        throw err;
    }
    const completed = await interventionRepository.complete(interventionId, { totalPrice: total_price, isPaid: is_paid });
    if (!completed) throw stateChangedError();
    return completed;
}

export async function getMyInterventions(clientId, { sort, limit, offset }) {
    const rows = await interventionRepository.findByClientId(clientId, { sort, limit, offset, cancelNoticeHours: CLIENT_CANCEL_NOTICE_HOURS });
    const hasMore = rows.length > limit;
    return { interventions: rows.slice(0, limit), hasMore };
}

export async function getTodayForTechnician(technicianId) {
    return interventionRepository.findByTechnicianToday(technicianId);
}

export async function getHistoryForTechnician(technicianId, { date, zone_id, client_id, sort, limit, offset }) {
    const rows = await interventionRepository.findByTechnicianId(technicianId, { date, zoneId: zone_id, clientId: client_id, sort, limit, offset });
    const hasMore = rows.length > limit;
    return { interventions: rows.slice(0, limit), hasMore };
}


export async function getAllInterventions({ date, start_at, zone_id, client_id, bike_id, fee_id, sort, limit, offset }) {
    const rows = await interventionRepository.findAll({ date, startAt: start_at, zoneId: zone_id, clientId: client_id, bikeId: bike_id, feeId: fee_id, sort, limit, offset });
    const hasMore = rows.length > limit;
    return { interventions: rows.slice(0, limit), hasMore };
}

export async function getPlanning({ start, end, technician_id, zone_id }) {
    const interventions = await interventionRepository.findForPlanning({ start, end, technicianId: technician_id, zoneId: zone_id });
    return { interventions };
}

export async function getInterventionDetail(userId, role, interventionId) {
    const allowed = await canAccessIntervention(userId, role, interventionId);
    if (!allowed) {
        const err = new Error('Intervention introuvable');
        err.status = 404;
        throw err;
    }
    const [detail, products, photos] = await Promise.all([
        interventionRepository.findDetailById(interventionId),
        interventionRepository.findProductsByInterventionId(interventionId),
        interventionRepository.findPhotosByInterventionId(interventionId),
    ]);
    return { ...detail, products, photos };
}

export async function canAccessIntervention(userId, role, interventionId) {
    if (role === 'admin') return true;
    const id = Number(interventionId);
    if (!Number.isInteger(id)) return false;
    const intervention = await interventionRepository.findById(id);
    if (!intervention) return false;
    if (role === 'client') return intervention.client_id === userId;
    if (role === 'technician') return intervention.technician_id === userId;
    return false;
}
