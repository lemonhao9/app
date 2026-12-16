import { getIO } from '../utils/socket.js';
import * as interventionRepository from '../repositories/interventionRepository.js';
import * as messageRepository from '../repositories/messageRepository.js';

const WRITABLE_STATES = ['prochainement', 'en cours'];

function notFoundError() {
    const err = new Error('Intervention introuvable');
    err.status = 404;
    return err;
}

function readOnlyError() {
    const err = new Error("Le fil est en lecture seule : l'intervention est terminée ou annulée");
    err.status = 409;
    return err;
}

export function isReadOnly(intervention) {
    return !WRITABLE_STATES.includes(intervention.state);
}

export async function findAccessibleIntervention(userId, role, interventionId) {
    const intervention = await interventionRepository.findById(interventionId);
    if (!intervention) throw notFoundError();
    if (role === 'admin') return intervention;
    if (role === 'client' && intervention.client_id === userId) return intervention;
    if (role === 'technician' && intervention.technician_id === userId) return intervention;
    throw notFoundError();
}

export function reassignmentMessage(previousTechnicianId, slot) {
    if (previousTechnicianId !== slot.technician_id) {
        return { systemEvent: 'technician_changed', content: `L'intervention a été confiée à ${slot.technician_name}, le ${slot.day_label} à ${slot.start_label}.` };
    }
    return { systemEvent: 'slot_changed', content: `Le rendez-vous a été déplacé au ${slot.day_label} à ${slot.start_label}.` };
}

export function broadcastMessage(message) {
    getIO()?.to(`intervention:${message.intervention_id}`).emit('message:new', message);
}

export async function getMessages(userId, role, interventionId, { before, limit }) {
    const intervention = await findAccessibleIntervention(userId, role, interventionId);
    const rows = await messageRepository.findByInterventionId(interventionId, { before, limit: limit + 1 });
    const hasMore = rows.length > limit;
    return { messages: hasMore ? rows.slice(1) : rows, hasMore, readOnly: isReadOnly(intervention) };
}

export async function sendMessage(userId, role, interventionId, content) {
    const intervention = await findAccessibleIntervention(userId, role, interventionId);
    if (isReadOnly(intervention)) throw readOnlyError();
    const message = await messageRepository.create({ interventionId, userId, content, writableStates: WRITABLE_STATES });
    if (!message) throw readOnlyError();
    broadcastMessage(message);
    return message;
}