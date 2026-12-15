import { RateLimiterRes } from 'rate-limiter-flexible';
import { socketJoinSchema, socketMessageSchema } from '../utils/schemas.js';
import * as messageService from '../services/messageService.js';
import * as userRepository from '../repositories/userRepository.js';
import { sessionError } from '../middlewares/authenticateSocket.js';
import { joinLimiter, messageLimiter } from './socketLimits.js';

function reply(socket, ack, payload) {
    if (typeof ack === 'function') return ack(payload);
    if (payload.error) socket.emit('error', { message: payload.error });
}

function errorMessage(err) {
    return err.status ? err.message : 'Une erreur est survenue';
}

async function findRefusal(socket, limiter) {
    try {
        await limiter.consume(socket.data.userId);
    } catch (err) {
        if (err instanceof RateLimiterRes) {
            return { error: `Trop de demandes : réessayez dans ${Math.ceil(err.msBeforeNext / 1000)} s` };
        }
        throw err;
    }
    const user = await userRepository.findById(socket.data.userId);
    const error = sessionError(user, socket.data.token);
    return error ? { error, disconnect: true } : null;
}

function guarded(socket, limiter, handler) {
    return async (payload, ack) => {
        let refusal;
        try {
            refusal = await findRefusal(socket, limiter);
        } catch {
            return reply(socket, ack, { error: 'Une erreur est survenue' });
        }
        if (!refusal) return handler(payload, ack);
        reply(socket, ack, { error: refusal.error });
        if (refusal.disconnect) socket.disconnect(true);
    };
}

export function registerInterventionHandlers(socket) {
    const { userId, role } = socket.data;

    socket.on('join:intervention', guarded(socket, joinLimiter, async (payload, ack) => {
        const parsed = socketJoinSchema.safeParse(payload);
        if (!parsed.success) return reply(socket, ack, { error: 'Données invalides' });
        try {
            await messageService.findAccessibleIntervention(userId, role, parsed.data.intervention_id);
            await socket.join(`intervention:${parsed.data.intervention_id}`);
            reply(socket, ack, { ok: true });
        } catch (err) {
            reply(socket, ack, { error: errorMessage(err) });
        }
    }));

    socket.on('message:send', guarded(socket, messageLimiter, async (payload, ack) => {
        const parsed = socketMessageSchema.safeParse(payload);
        if (!parsed.success) return reply(socket, ack, { error: parsed.error.issues[0].message });
        try {
            const message = await messageService.sendMessage(userId, role, parsed.data.intervention_id, parsed.data.content);
            reply(socket, ack, { ok: true, message });
        } catch (err) {
            reply(socket, ack, { error: errorMessage(err) });
        }
    }));
}