import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as messageService from '../../src/services/messageService.js';
import { registerInterventionHandlers } from '../../src/sockets/interventionSocket.js';

vi.mock('../../src/services/messageService.js');

function makeSocket() {
    const handlers = {};
    return {
        data: { userId: 1, role: 'client' },
        on: vi.fn((event, handler) => { handlers[event] = handler; }),
        join: vi.fn(),
        emit: vi.fn(),
        trigger: (event, payload, ack) => handlers[event](payload, ack),
    };
}

function notFound() {
    const err = new Error('Intervention introuvable');
    err.status = 404;
    return err;
}

let socket;

beforeEach(() => {
    vi.resetAllMocks();
    socket = makeSocket();
    registerInterventionHandlers(socket);
});

describe('join:intervention', () => {
    it("rejoint la room après avoir vérifié l'accès", async () => {
        messageService.findAccessibleIntervention.mockResolvedValue({ intervention_id: 42 });
        const ack = vi.fn();

        await socket.trigger('join:intervention', { intervention_id: 42 }, ack);

        expect(messageService.findAccessibleIntervention).toHaveBeenCalledWith(1, 'client', 42);
        expect(socket.join).toHaveBeenCalledWith('intervention:42');
        expect(ack).toHaveBeenCalledWith({ ok: true });
    });

    it('refuse sans rejoindre si l\'accès est refusé', async () => {
        messageService.findAccessibleIntervention.mockRejectedValue(notFound());
        const ack = vi.fn();

        await socket.trigger('join:intervention', { intervention_id: 42 }, ack);

        expect(socket.join).not.toHaveBeenCalled();
        expect(ack).toHaveBeenCalledWith({ error: 'Intervention introuvable' });
    });

    it('refuse des données invalides sans interroger la base', async () => {
        const ack = vi.fn();

        await socket.trigger('join:intervention', { intervention_id: '42; DROP' }, ack);

        expect(messageService.findAccessibleIntervention).not.toHaveBeenCalled();
        expect(ack).toHaveBeenCalledWith({ error: 'Données invalides' });
    });

    it("émet l'erreur quand le client n'attend pas de réponse", async () => {
        messageService.findAccessibleIntervention.mockRejectedValue(notFound());

        await socket.trigger('join:intervention', { intervention_id: 42 });

        expect(socket.emit).toHaveBeenCalledWith('error', { message: 'Intervention introuvable' });
    });
});

describe('message:send', () => {
    it('enregistre le texte nettoyé et renvoie le message', async () => {
        const message = { message_id: 7, content: 'Bonjour' };
        messageService.sendMessage.mockResolvedValue(message);
        const ack = vi.fn();

        await socket.trigger('message:send', { intervention_id: 42, content: '  Bonjour ' }, ack);

        expect(messageService.sendMessage).toHaveBeenCalledWith(1, 'client', 42, 'Bonjour');
        expect(ack).toHaveBeenCalledWith({ ok: true, message });
    });

    it('renvoie la raison du refus d\'un message invalide', async () => {
        const ack = vi.fn();

        await socket.trigger('message:send', { intervention_id: 42, content: '   ' }, ack);

        expect(messageService.sendMessage).not.toHaveBeenCalled();
        expect(ack).toHaveBeenCalledWith({ error: 'Le message est vide' });
    });

    it('masque le détail des erreurs inattendues', async () => {
        messageService.sendMessage.mockRejectedValue(new Error('relation "intervention_comment" does not exist'));
        const ack = vi.fn();

        await socket.trigger('message:send', { intervention_id: 42, content: 'Bonjour' }, ack);

        expect(ack).toHaveBeenCalledWith({ error: 'Une erreur est survenue' });
    });

    it('ne fait rien de plus quand tout va bien et que le client n\'attend pas de réponse', async () => {
        messageService.sendMessage.mockResolvedValue({ message_id: 7 });

        await socket.trigger('message:send', { intervention_id: 42, content: 'Bonjour' });

        expect(socket.emit).not.toHaveBeenCalled();
    });
});