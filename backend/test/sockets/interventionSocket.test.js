import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RateLimiterRes } from 'rate-limiter-flexible';
import * as messageService from '../../src/services/messageService.js';
import * as userRepository from '../../src/repositories/userRepository.js';
import { joinLimiter, messageLimiter } from '../../src/sockets/socketLimits.js';
import { registerInterventionHandlers } from '../../src/sockets/interventionSocket.js';

vi.mock('../../src/services/messageService.js');
vi.mock('../../src/repositories/userRepository.js');
vi.mock('../../src/sockets/socketLimits.js', () => ({
    joinLimiter: { consume: vi.fn() },
    messageLimiter: { consume: vi.fn() },
}));

const activeUser = { user_id: 1, role: 'client', is_active: true, must_change_password: false, password_changed_epoch: null };

function makeSocket() {
    const handlers = {};
    return {
        data: { userId: 1, role: 'client', token: { iat: 1000, exp: 4102444800 } },
        on: vi.fn((event, handler) => { handlers[event] = handler; }),
        join: vi.fn(),
        emit: vi.fn(),
        disconnect: vi.fn(),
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
    userRepository.findById.mockResolvedValue(activeUser);
    joinLimiter.consume.mockResolvedValue({});
    messageLimiter.consume.mockResolvedValue({});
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


describe('contrôles communs à chaque événement', () => {
    it.each([
        ['join:intervention', joinLimiter, { intervention_id: 42 }],
        ['message:send', messageLimiter, { intervention_id: 42, content: 'Bonjour' }],
    ])("%s compte dans la limite de l'utilisateur", async (event, limiter, payload) => {
        await socket.trigger(event, payload, vi.fn());

        expect(limiter.consume).toHaveBeenCalledWith(1);
    });

    it('refuse au-delà de la limite, avec le délai à attendre, sans couper la connexion', async () => {
        messageLimiter.consume.mockRejectedValue(new RateLimiterRes(0, 12400));
        const ack = vi.fn();

        await socket.trigger('message:send', { intervention_id: 42, content: 'Bonjour' }, ack);

        expect(ack).toHaveBeenCalledWith({ error: 'Trop de demandes : réessayez dans 13 s' });
        expect(userRepository.findById).not.toHaveBeenCalled();
        expect(messageService.sendMessage).not.toHaveBeenCalled();
        expect(socket.disconnect).not.toHaveBeenCalled();
    });

    it.each([
        ['désactivé', { ...activeUser, is_active: false }, 'Compte introuvable ou désactivé'],
        ['supprimé', null, 'Compte introuvable ou désactivé'],
        ['dont le mot de passe a changé depuis la connexion', { ...activeUser, password_changed_epoch: '2000' }, 'Session expirée : veuillez vous reconnecter'],
        ['qui doit remplacer un mot de passe provisoire', { ...activeUser, must_change_password: true }, 'Changement du mot de passe provisoire requis'],
    ])('coupe la connexion d\'un compte %s, sans traiter le message', async (_label, user, error) => {
        userRepository.findById.mockResolvedValue(user);
        const ack = vi.fn();

        await socket.trigger('message:send', { intervention_id: 42, content: 'Bonjour' }, ack);

        expect(ack).toHaveBeenCalledWith({ error });
        expect(socket.disconnect).toHaveBeenCalledWith(true);
        expect(messageService.sendMessage).not.toHaveBeenCalled();
    });

    it('coupe la connexion quand le jeton a expiré depuis la connexion', async () => {
        socket.data.token.exp = Math.floor(Date.now() / 1000) - 1;
        const ack = vi.fn();

        await socket.trigger('join:intervention', { intervention_id: 42 }, ack);

        expect(ack).toHaveBeenCalledWith({ error: 'Session expirée : veuillez vous reconnecter' });
        expect(socket.disconnect).toHaveBeenCalledWith(true);
        expect(socket.join).not.toHaveBeenCalled();
    });

    it("renvoie une erreur générique sans couper la connexion si la base ne répond pas", async () => {
        userRepository.findById.mockRejectedValue(new Error('ECONNREFUSED 10.0.0.5:5432'));
        const ack = vi.fn();

        await socket.trigger('message:send', { intervention_id: 42, content: 'Bonjour' }, ack);

        expect(ack).toHaveBeenCalledWith({ error: 'Une erreur est survenue' });
        expect(socket.disconnect).not.toHaveBeenCalled();
        expect(messageService.sendMessage).not.toHaveBeenCalled();
    });
});