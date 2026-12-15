import { describe, it, expect, vi, afterAll } from 'vitest';
import { createServer } from 'node:http';
import { initSocket, getIO, disconnectUser, removeUserFromRoom } from '../../src/utils/socket.js';

describe('utils/socket', () => {
    afterAll(() => {
        getIO()?.close();
    });

    it("ne fait rien avant le démarrage du serveur Socket.io (scripts, tests)", () => {
        expect(() => disconnectUser(7)).not.toThrow();
        expect(() => removeUserFromRoom(7, 'intervention:1')).not.toThrow();
    });

    it("limite la taille d'un paquet reçu à 16 Ko", () => {
        const io = initSocket(createServer());

        expect(io.opts.maxHttpBufferSize).toBe(16 * 1024);
    });

    it("coupe toutes les connexions de l'utilisateur, sur tous les onglets", () => {
        const disconnectSockets = vi.fn();
        const inRoom = vi.spyOn(getIO(), 'in').mockReturnValue({ disconnectSockets });

        disconnectUser(7);

        expect(inRoom).toHaveBeenCalledWith('user:7');
        expect(disconnectSockets).toHaveBeenCalledWith(true);
    });

    it("retire toutes les connexions de l'utilisateur d'une room, sans les couper", () => {
        const socketsLeave = vi.fn();
        const inRoom = vi.spyOn(getIO(), 'in').mockReturnValue({ socketsLeave });

        removeUserFromRoom(9, 'intervention:1');

        expect(inRoom).toHaveBeenCalledWith('user:9');
        expect(socketsLeave).toHaveBeenCalledWith('intervention:1');
    });
});