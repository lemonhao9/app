import { registerInterventionHandlers } from './interventionSocket.js';

const MAX_TIMER_MS = 2147483647;

export function handleConnection(socket) {
    const { userId, token } = socket.data;
    socket.join(`user:${userId}`);
    if (typeof token?.exp === 'number') {
        const remaining = Math.min(Math.max(token.exp * 1000 - Date.now(), 0), MAX_TIMER_MS);
        const timer = setTimeout(() => socket.disconnect(true), remaining);
        socket.on('disconnect', () => clearTimeout(timer));
    }
    registerInterventionHandlers(socket);
}