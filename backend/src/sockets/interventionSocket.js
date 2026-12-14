import { socketJoinSchema, socketMessageSchema } from '../utils/schemas.js';
import * as messageService from '../services/messageService.js';

function reply(socket, ack, payload) {
    if (typeof ack === 'function') return ack(payload);
    if (payload.error) socket.emit('error', { message: payload.error });
}

function errorMessage(err) {
    return err.status ? err.message : 'Une erreur est survenue';
}

export function registerInterventionHandlers(socket) {
    const { userId, role } = socket.data;

    socket.on('join:intervention', async (payload, ack) => {
        const parsed = socketJoinSchema.safeParse(payload);
        if (!parsed.success) return reply(socket, ack, { error: 'Données invalides' });
        try {
            await messageService.findAccessibleIntervention(userId, role, parsed.data.intervention_id);
            await socket.join(`intervention:${parsed.data.intervention_id}`);
            reply(socket, ack, { ok: true });
        } catch (err) {
            reply(socket, ack, { error: errorMessage(err) });
        }
    });

    socket.on('message:send', async (payload, ack) => {
        const parsed = socketMessageSchema.safeParse(payload);
        if (!parsed.success) return reply(socket, ack, { error: parsed.error.issues[0].message });
        try {
            const message = await messageService.sendMessage(userId, role, parsed.data.intervention_id, parsed.data.content);
            reply(socket, ack, { ok: true, message });
        } catch (err) {
            reply(socket, ack, { error: errorMessage(err) });
        }
    });
}