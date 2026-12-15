import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerInterventionHandlers } from '../../src/sockets/interventionSocket.js';
import { handleConnection } from '../../src/sockets/connection.js';

vi.mock('../../src/sockets/interventionSocket.js');

const NOW = new Date('2026-12-14T10:00:00Z');

function makeSocket(exp) {
    const handlers = {};
    return {
        data: { userId: 7, role: 'technician', token: { iat: 1000, exp } },
        join: vi.fn(),
        disconnect: vi.fn(),
        on: vi.fn((event, handler) => { handlers[event] = handler; }),
        trigger: (event) => handlers[event](),
    };
}

beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
});

afterEach(() => {
    vi.useRealTimers();
});

describe('handleConnection', () => {
    it("place la connexion dans la room de l'utilisateur et branche les événements", () => {
        const socket = makeSocket(NOW.getTime() / 1000 + 3600);

        handleConnection(socket);

        expect(socket.join).toHaveBeenCalledWith('user:7');
        expect(registerInterventionHandlers).toHaveBeenCalledWith(socket);
    });

    it("coupe la connexion à l'expiration du jeton", () => {
        const socket = makeSocket(NOW.getTime() / 1000 + 3600);

        handleConnection(socket);
        vi.advanceTimersByTime(3600 * 1000 - 1);
        expect(socket.disconnect).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);

        expect(socket.disconnect).toHaveBeenCalledWith(true);
    });

    it('oublie le minuteur quand la connexion se ferme avant', () => {
        const socket = makeSocket(NOW.getTime() / 1000 + 3600);

        handleConnection(socket);
        socket.trigger('disconnect');
        vi.advanceTimersByTime(3600 * 1000);

        expect(socket.disconnect).not.toHaveBeenCalled();
    });

    it("ne coupe pas trop tôt un jeton valable plus de 24 jours (limite de setTimeout)", () => {
        const socket = makeSocket(NOW.getTime() / 1000 + 30 * 24 * 3600);

        handleConnection(socket);
        vi.advanceTimersByTime(1000);

        expect(socket.disconnect).not.toHaveBeenCalled();
    });

    it("n'installe pas de minuteur sans date d'expiration", () => {
        const socket = makeSocket(undefined);

        handleConnection(socket);

        expect(vi.getTimerCount()).toBe(0);
        expect(socket.on).not.toHaveBeenCalled();
    });
});