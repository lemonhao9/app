import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as interventionRepository from '../../src/repositories/interventionRepository.js';
import * as messageRepository from '../../src/repositories/messageRepository.js';
import * as socketUtil from '../../src/utils/socket.js';
import * as messageService from '../../src/services/messageService.js';

vi.mock('../../src/repositories/interventionRepository.js');
vi.mock('../../src/repositories/messageRepository.js');
vi.mock('../../src/utils/socket.js');

const intervention = { intervention_id: 42, client_id: 1, technician_id: 9, state: 'prochainement' };

let emit;
let to;

beforeEach(() => {
    vi.resetAllMocks();
    emit = vi.fn();
    to = vi.fn(() => ({ emit }));
    socketUtil.getIO.mockReturnValue({ to });
});

describe('messageService.findAccessibleIntervention', () => {
    it("lève une 404 si l'intervention n'existe pas, même pour l'admin", async () => {
        interventionRepository.findById.mockResolvedValue(null);

        await expect(messageService.findAccessibleIntervention(5, 'admin', 99)).rejects.toMatchObject({ status: 404 });
    });

    it.each([
        ['le client', 1, 'client'],
        ['le technicien assigné', 9, 'technician'],
        ["l'admin", 5, 'admin'],
    ])("donne accès à %s", async (_label, userId, role) => {
        interventionRepository.findById.mockResolvedValue(intervention);

        await expect(messageService.findAccessibleIntervention(userId, role, 42)).resolves.toEqual(intervention);
    });

    it.each([
        ['un autre client', 2, 'client'],
        ['un autre technicien', 8, 'technician'],
        ['le client avec le rôle technicien', 1, 'technician'],
        ['un rôle inconnu', 1, 'visitor'],
    ])("lève une 404 pour %s", async (_label, userId, role) => {
        interventionRepository.findById.mockResolvedValue(intervention);

        await expect(messageService.findAccessibleIntervention(userId, role, 42)).rejects.toMatchObject({ status: 404 });
    });
});

describe('messageService.getMessages', () => {
    it("vérifie l'accès avant de lire le fil", async () => {
        interventionRepository.findById.mockResolvedValue(intervention);

        await expect(messageService.getMessages(2, 'client', 42, { limit: 50 })).rejects.toMatchObject({ status: 404 });
        expect(messageRepository.findByInterventionId).not.toHaveBeenCalled();
    });

    it('demande un message de plus pour savoir s\'il en reste avant', async () => {
        interventionRepository.findById.mockResolvedValue(intervention);
        messageRepository.findByInterventionId.mockResolvedValue([{ message_id: 1 }, { message_id: 2 }]);

        const page = await messageService.getMessages(1, 'client', 42, { before: 10, limit: 2 });

        expect(messageRepository.findByInterventionId).toHaveBeenCalledWith(42, { before: 10, limit: 3 });
        expect(page).toEqual({ messages: [{ message_id: 1 }, { message_id: 2 }], hasMore: false, readOnly: false });
    });

    it('retire le plus ancien message en trop et signale la suite', async () => {
        interventionRepository.findById.mockResolvedValue(intervention);
        messageRepository.findByInterventionId.mockResolvedValue([{ message_id: 1 }, { message_id: 2 }, { message_id: 3 }]);

        const page = await messageService.getMessages(9, 'technician', 42, { limit: 2 });

        expect(page).toEqual({ messages: [{ message_id: 2 }, { message_id: 3 }], hasMore: true, readOnly: false });
    });

    it.each(['terminée', 'annulée'])("signale un fil en lecture seule quand l'intervention est %s, sans empêcher la lecture", async (state) => {
        interventionRepository.findById.mockResolvedValue({ ...intervention, state });
        messageRepository.findByInterventionId.mockResolvedValue([{ message_id: 1 }]);

        const page = await messageService.getMessages(1, 'client', 42, { limit: 50 });

        expect(page).toEqual({ messages: [{ message_id: 1 }], hasMore: false, readOnly: true });
    });
});

describe('messageService.sendMessage', () => {
    it("n'enregistre rien et ne diffuse rien sans accès", async () => {
        interventionRepository.findById.mockResolvedValue(intervention);

        await expect(messageService.sendMessage(8, 'technician', 42, 'Bonjour')).rejects.toMatchObject({ status: 404 });
        expect(messageRepository.create).not.toHaveBeenCalled();
        expect(emit).not.toHaveBeenCalled();
    });

    it('enregistre le message puis le diffuse dans la room de l\'intervention', async () => {
        interventionRepository.findById.mockResolvedValue(intervention);
        const message = { message_id: 7, intervention_id: 42, user_id: 1, author_name: 'Alice', author_role: 'client', content: 'Bonjour' };
        messageRepository.create.mockResolvedValue(message);

        const result = await messageService.sendMessage(1, 'client', 42, 'Bonjour');

        expect(messageRepository.create).toHaveBeenCalledWith({ interventionId: 42, userId: 1, content: 'Bonjour', writableStates: ['prochainement', 'en cours'] });
        expect(to).toHaveBeenCalledWith('intervention:42');
        expect(emit).toHaveBeenCalledWith('message:new', message);
        expect(result).toEqual(message);
    });

    it.each([
        ['le client', 1, 'client', 'terminée'],
        ['le technicien', 9, 'technician', 'annulée'],
        ["l'admin", 5, 'admin', 'terminée'],
    ])("refuse (409) que %s écrive dans le fil d'une intervention %s, sans rien enregistrer ni diffuser", async (_label, userId, role, state) => {
        interventionRepository.findById.mockResolvedValue({ ...intervention, state });

        await expect(messageService.sendMessage(userId, role, 42, 'Bonjour')).rejects.toMatchObject({
            status: 409,
            message: "Le fil est en lecture seule : l'intervention est terminée ou annulée",
        });
        expect(messageRepository.create).not.toHaveBeenCalled();
        expect(emit).not.toHaveBeenCalled();
    });

    it("refuse (409) sans diffuser si l'intervention se termine entre la vérification et l'enregistrement", async () => {
        interventionRepository.findById.mockResolvedValue(intervention);
        messageRepository.create.mockResolvedValue(null);

        await expect(messageService.sendMessage(1, 'client', 42, 'Bonjour')).rejects.toMatchObject({ status: 409 });
        expect(emit).not.toHaveBeenCalled();
    });

    it("ne diffuse rien si l'enregistrement échoue", async () => {
        interventionRepository.findById.mockResolvedValue(intervention);
        messageRepository.create.mockRejectedValue(new Error('connexion perdue'));

        await expect(messageService.sendMessage(1, 'client', 42, 'Bonjour')).rejects.toThrow('connexion perdue');
        expect(emit).not.toHaveBeenCalled();
    });

    it('fonctionne sans serveur Socket.io (scripts, tests)', async () => {
        socketUtil.getIO.mockReturnValue(undefined);
        interventionRepository.findById.mockResolvedValue(intervention);
        messageRepository.create.mockResolvedValue({ message_id: 7, intervention_id: 42 });

        await expect(messageService.sendMessage(5, 'admin', 42, 'Bonjour')).resolves.toEqual({ message_id: 7, intervention_id: 42 });
    });
});

describe('messageService.reassignmentMessage', () => {
    const slot = { technician_id: 7, technician_name: 'Marie', day_label: '12/01/2027', start_label: '14h00' };

    it('annonce le nouveau technicien, la date et l\'heure quand le technicien change', () => {
        expect(messageService.reassignmentMessage(9, slot)).toEqual({
            systemEvent: 'technician_changed',
            content: "L'intervention a été confiée à Marie, le 12/01/2027 à 14h00.",
        });
    });

    it("annonce seulement le nouvel horaire quand le technicien reste le même", () => {
        expect(messageService.reassignmentMessage(7, slot)).toEqual({
            systemEvent: 'slot_changed',
            content: 'Le rendez-vous a été déplacé au 12/01/2027 à 14h00.',
        });
    });

    it("annonce un nouveau technicien quand l'intervention n'en avait plus", () => {
        expect(messageService.reassignmentMessage(null, slot).systemEvent).toBe('technician_changed');
    });
});

describe('messageService.isReadOnly', () => {
    it.each([
        ['prochainement', false],
        ['en cours', false],
        ['terminée', true],
        ['annulée', true],
    ])("intervention %s : lecture seule = %s", (state, expected) => {
        expect(messageService.isReadOnly({ state })).toBe(expected);
    });
});
