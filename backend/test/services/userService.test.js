import { describe, it, expect, vi, beforeEach } from 'vitest';
import bcrypt from 'bcryptjs';
import * as userRepository from '../../src/repositories/userRepository.js';
import * as bikeRepository from '../../src/repositories/bikeRepository.js';
import * as interventionRepository from '../../src/repositories/interventionRepository.js';
import * as messageRepository from '../../src/repositories/messageRepository.js';
import * as addressRepository from '../../src/repositories/addressRepository.js';
import * as db from '../../src/utils/db.js';
import * as fileStorage from '../../src/utils/fileStorage.js';
import * as socketUtil from '../../src/utils/socket.js';
import * as slotGenerationService from '../../src/services/slotGenerationService.js';
import * as userService from '../../src/services/userService.js';

vi.mock('../../src/repositories/userRepository.js');
vi.mock('../../src/repositories/bikeRepository.js');
vi.mock('../../src/repositories/interventionRepository.js');
vi.mock('../../src/repositories/messageRepository.js');
vi.mock('../../src/repositories/addressRepository.js');
vi.mock('../../src/utils/db.js');
vi.mock('../../src/utils/fileStorage.js');
vi.mock('../../src/utils/socket.js');
vi.mock('../../src/services/slotGenerationService.js');
vi.mock('bcryptjs');


const currentUser = {
    user_id: 1,
    email: 'tech@homecycl.fr',
    name: 'Jean',
    phone: '0600000000',
    picture: null,
    password_hash: 'hashed-old',
    role: 'technician',
    is_active: true,
};

beforeEach(() => {
    vi.resetAllMocks();
    userRepository.findById.mockResolvedValue({ ...currentUser });
    userRepository.update.mockImplementation((id, data) => Promise.resolve({ user_id: id, ...data }));
});

describe('userService.updateProfile', () => {
    it('lève une 409 si le nouvel email est déjà pris par un autre utilisateur', async () => {
        userRepository.findByEmail.mockResolvedValue({ user_id: 2, email: 'autre@homecycl.fr' });

        await expect(userService.updateProfile(1, { email: 'autre@homecycl.fr' })).rejects.toMatchObject({ status: 409 });
    });

    it("n'appelle pas findByEmail si l'email n'a pas changé", async () => {
        await userService.updateProfile(1, { email: currentUser.email });

        expect(userRepository.findByEmail).not.toHaveBeenCalled();
    });

    it('lève une 400 si le mot de passe actuel est incorrect (pas une 401, qui déconnecterait)', async () => {
        bcrypt.compare.mockResolvedValue(false);

        await expect(userService.updateProfile(1, { newPassword: 'nouveauMdp123', currentPassword: 'faux' }))
            .rejects.toMatchObject({ status: 400 });
    });

    it('change le mot de passe si l\'ancien est correct', async () => {
        bcrypt.compare.mockResolvedValue(true);
        bcrypt.hash.mockResolvedValue('hashed-new');

        await userService.updateProfile(1, { newPassword: 'nouveauMdp123', currentPassword: 'ancien' });

        expect(bcrypt.hash).toHaveBeenCalledWith('nouveauMdp123', 12);
        expect(userRepository.update).toHaveBeenCalledWith(1, expect.objectContaining({ passwordHash: 'hashed-new' }));
    });

    it('met à jour name/phone sans toucher au mot de passe ni à l\'email si non fournis', async () => {
        await userService.updateProfile(1, { name: 'Nouveau nom' });

        expect(userRepository.update).toHaveBeenCalledWith(1, expect.objectContaining({
            name: 'Nouveau nom',
            phone: currentUser.phone,
            email: currentUser.email,
            passwordHash: currentUser.password_hash,
        }));
    });
});


describe('userService.deleteAccount', () => {
    it("lève une 404 si l'utilisateur n'existe pas", async () => {
        userRepository.findById.mockResolvedValue(null);

        await expect(userService.deleteAccount(1)).rejects.toMatchObject({ status: 404 });
        expect(db.getClient).not.toHaveBeenCalled();
    });

    it('annule les interventions, efface les données et supprime les fichiers dans une transaction', async () => {
        const client = { query: vi.fn(), release: vi.fn() };
        db.getClient.mockResolvedValue(client);
        userRepository.findById.mockResolvedValue({ ...currentUser, picture: '/uploads/moi.jpg' });
        bikeRepository.findByUserId.mockResolvedValue([{ bike_id: 3, photo: '/uploads/velo.jpg' }, { bike_id: 4, photo: null }]);
        interventionRepository.removePhotosByClientId.mockResolvedValue(['/uploads/inter.jpg']);

        await userService.deleteAccount(1);

        expect(client.query).toHaveBeenNthCalledWith(1, 'BEGIN');
        expect(interventionRepository.cancelActiveByClientId).toHaveBeenCalledWith(1, client);
        expect(interventionRepository.removePhotosByClientId).toHaveBeenCalledWith(1, client);
        expect(messageRepository.removeByClientId).toHaveBeenCalledWith(1, client);
        expect(interventionRepository.anonymizeAddressesByClientId).toHaveBeenCalledWith(1, client);
        expect(bikeRepository.removeUnreferencedByUserId).toHaveBeenCalledWith(1, client);
        expect(bikeRepository.clearPhotosByUserId).toHaveBeenCalledWith(1, client);
        expect(userRepository.anonymize).toHaveBeenCalledWith(1, client);
        expect(userRepository.deleteAddresses).toHaveBeenCalledWith(1, client);
        expect(client.query).toHaveBeenLastCalledWith('COMMIT');
        expect(client.release).toHaveBeenCalled();
        expect(fileStorage.deletePhotoFile.mock.calls.map(call => call[0]).sort())
            .toEqual(['/uploads/inter.jpg', '/uploads/moi.jpg', '/uploads/velo.jpg']);
        expect(socketUtil.disconnectUser).toHaveBeenCalledWith(1);
    });

    it('annule la transaction et ne supprime aucun fichier si une étape échoue', async () => {
        const client = { query: vi.fn(), release: vi.fn() };
        db.getClient.mockResolvedValue(client);
        bikeRepository.findByUserId.mockResolvedValue([{ bike_id: 3, photo: '/uploads/velo.jpg' }]);
        userRepository.anonymize.mockRejectedValue(new Error('boom'));

        await expect(userService.deleteAccount(1)).rejects.toThrow('boom');

        expect(client.query).toHaveBeenLastCalledWith('ROLLBACK');
        expect(client.release).toHaveBeenCalled();
        expect(fileStorage.deletePhotoFile).not.toHaveBeenCalled();
        expect(socketUtil.disconnectUser).not.toHaveBeenCalled();
    });

    it("refuse la suppression (409) tant qu'une intervention est en cours", async () => {
        interventionRepository.countInProgressByClientId.mockResolvedValue(1);

        await expect(userService.deleteAccount(1)).rejects.toMatchObject({ status: 409 });
        expect(db.getClient).not.toHaveBeenCalled();
    });
});

describe('userService.createTechnician', () => {
    it("lève une 409 sans créer le compte si l'email est déjà utilisé", async () => {
        userRepository.findByEmail.mockResolvedValue({ user_id: 2 });

        await expect(userService.createTechnician({ email: 'pris@homecycl.fr', name: 'Paul' })).rejects.toMatchObject({ status: 409 });
        expect(userRepository.createWithTemporaryPassword).not.toHaveBeenCalled();
    });

    it('génère un mot de passe provisoire, ne stocke que son hash et le renvoie une fois', async () => {
        userRepository.findByEmail.mockResolvedValue(null);
        bcrypt.hash.mockResolvedValue('hashed-temp');
        userRepository.createWithTemporaryPassword.mockResolvedValue({ user_id: 9, role: 'technician', must_change_password: true });

        const result = await userService.createTechnician({ email: 'tech@homecycl.fr', name: 'Paul' });

        expect(result.temporaryPassword).toMatch(/^[A-HJ-NP-Za-km-z2-9]{12}$/);
        expect(bcrypt.hash).toHaveBeenCalledWith(result.temporaryPassword, 12);
        expect(userRepository.createWithTemporaryPassword).toHaveBeenCalledWith(expect.objectContaining({
            passwordHash: 'hashed-temp', role: 'technician', phone: null,
        }));
        expect(result.user).toEqual({ user_id: 9, role: 'technician', must_change_password: true });
    });

    it('génère des mots de passe provisoires différents à chaque appel', () => {
        const passwords = new Set(Array.from({ length: 50 }, () => userService.generateTemporaryPassword()));

        expect(passwords.size).toBe(50);
    });
});

describe('userService.regenerateTemporaryPassword', () => {
    it("lève une 404 si l'utilisateur n'existe pas", async () => {
        userRepository.findById.mockResolvedValue(null);

        await expect(userService.regenerateTemporaryPassword(1)).rejects.toMatchObject({ status: 404 });
        expect(userRepository.resetTemporaryPassword).not.toHaveBeenCalled();
    });

    it("lève une 404 si l'utilisateur n'est pas un technicien", async () => {
        userRepository.findById.mockResolvedValue({ ...currentUser, role: 'client' });

        await expect(userService.regenerateTemporaryPassword(1)).rejects.toMatchObject({ status: 404 });
        expect(userRepository.resetTemporaryPassword).not.toHaveBeenCalled();
    });

    it('lève une 409 si le compte est désactivé', async () => {
        userRepository.findById.mockResolvedValue({ ...currentUser, is_active: false });

        await expect(userService.regenerateTemporaryPassword(1)).rejects.toMatchObject({ status: 409 });
        expect(userRepository.resetTemporaryPassword).not.toHaveBeenCalled();
        expect(socketUtil.disconnectUser).not.toHaveBeenCalled();
    });

    it('génère un nouveau provisoire, ne stocke que son hash et le renvoie une fois', async () => {
        bcrypt.hash.mockResolvedValue('hashed-temp');
        userRepository.resetTemporaryPassword.mockResolvedValue({ user_id: 1, role: 'technician', must_change_password: true });

        const result = await userService.regenerateTemporaryPassword(1);

        expect(result.temporaryPassword).toMatch(/^[A-HJ-NP-Za-km-z2-9]{12}$/);
        expect(bcrypt.hash).toHaveBeenCalledWith(result.temporaryPassword, 12);
        expect(userRepository.resetTemporaryPassword).toHaveBeenCalledWith(1, 'hashed-temp');
        expect(result.user).toEqual({ user_id: 1, role: 'technician', must_change_password: true });
        expect(socketUtil.disconnectUser).toHaveBeenCalledWith(1);
    });
});

describe('userService.listUsers', () => {
    const row = (id) => ({ user_id: id, email: `u${id}@hch.fr`, name: `U${id}`, phone: null, role: 'client', picture: null, is_active: true, must_change_password: false });

    it('sans limite, renvoie tout et hasMore à false', async () => {
        userRepository.findAll.mockResolvedValue([row(1), row(2)]);

        const result = await userService.listUsers({ role: 'client' });

        expect(userRepository.findAll).toHaveBeenCalledWith({ role: 'client', q: undefined, limit: undefined, offset: undefined });
        expect(result.users).toHaveLength(2);
        expect(result.hasMore).toBe(false);
    });

    it('avec limite, retire la ligne en trop et signale hasMore', async () => {
        userRepository.findAll.mockResolvedValue([row(1), row(2), row(3)]);

        const result = await userService.listUsers({ q: 'u', limit: 2, offset: 0 });

        expect(result.users.map(u => u.user_id)).toEqual([1, 2]);
        expect(result.hasMore).toBe(true);
    });

    it("ne renvoie jamais le hash du mot de passe", async () => {
        userRepository.findAll.mockResolvedValue([{ ...row(1), password_hash: 'hash' }]);

        const result = await userService.listUsers();

        expect(result.users[0]).not.toHaveProperty('password_hash');
    });
});

describe('userService.listClients', () => {
    const row = (id, extra = {}) => ({ user_id: id, email: `c${id}@hch.fr`, name: `C${id}`, phone: null, is_active: true, deleted_at: null, address_name: null, zone_name: null, bike_count: 0, total: 3, ...extra });

    it('renvoie le total sans le répéter dans chaque ligne', async () => {
        userRepository.findClients.mockResolvedValue([row(1), row(2)]);

        const result = await userService.listClients({ limit: 20, offset: 0 });

        expect(result.total).toBe(3);
        expect(result.clients).toHaveLength(2);
        expect(result.clients[0]).not.toHaveProperty('total');
    });

    it('renvoie un total à 0 quand aucun client ne correspond', async () => {
        userRepository.findClients.mockResolvedValue([]);

        const result = await userService.listClients({ limit: 20, offset: 0 });

        expect(result).toEqual({ total: 0, clients: [] });
    });

    it('signale un compte supprimé sans exposer deleted_at ni le hash', async () => {
        userRepository.findClients.mockResolvedValue([row(1, { is_active: false, deleted_at: new Date(), password_hash: 'hash' })]);

        const result = await userService.listClients({ limit: 20, offset: 0 });

        expect(result.clients[0].is_deleted).toBe(true);
        expect(result.clients[0]).not.toHaveProperty('deleted_at');
        expect(result.clients[0]).not.toHaveProperty('password_hash');
    });
});

describe('userService.getClientDetails', () => {
    const client = { ...currentUser, user_id: 6, role: 'client', deleted_at: null };

    it('renvoie le client, ses adresses et ses vélos', async () => {
        userRepository.findById.mockResolvedValue(client);
        addressRepository.findByUserId.mockResolvedValue([{ address_id: 1 }]);
        bikeRepository.findByUserId.mockResolvedValue([{ bike_id: 2 }]);

        const result = await userService.getClientDetails(6);

        expect(result.client.user_id).toBe(6);
        expect(result.client).not.toHaveProperty('password_hash');
        expect(result.addresses).toEqual([{ address_id: 1 }]);
        expect(result.bikes).toEqual([{ bike_id: 2 }]);
    });

    it('lève une 404 si le compte est inconnu', async () => {
        userRepository.findById.mockResolvedValue(null);

        await expect(userService.getClientDetails(99)).rejects.toMatchObject({ status: 404 });
        expect(addressRepository.findByUserId).not.toHaveBeenCalled();
    });

    it("lève une 404 si le compte n'est pas un client", async () => {
        userRepository.findById.mockResolvedValue({ ...client, role: 'technician' });

        await expect(userService.getClientDetails(6)).rejects.toMatchObject({ status: 404 });
        expect(bikeRepository.findByUserId).not.toHaveBeenCalled();
    });
});

describe('userService.updateUserByAdmin', () => {
    it('lève une 409 sur un compte supprimé', async () => {
        userRepository.findById.mockResolvedValue({ ...currentUser, is_active: false, deleted_at: new Date() });

        await expect(userService.updateUserByAdmin(1, { name: 'Nouveau' })).rejects.toMatchObject({ status: 409 });
        expect(userRepository.updateIdentity).not.toHaveBeenCalled();
    });

    it("lève une 409 si l'e-mail appartient à un autre compte", async () => {
        userRepository.findByEmail.mockResolvedValue({ user_id: 2 });

        await expect(userService.updateUserByAdmin(1, { email: 'pris@homecycl.fr' })).rejects.toMatchObject({ status: 409 });
        expect(userRepository.updateIdentity).not.toHaveBeenCalled();
    });

    it('conserve les champs non envoyés et efface le téléphone si null', async () => {
        userRepository.updateIdentity.mockImplementation((id, data) => Promise.resolve({ ...currentUser, ...data }));

        const user = await userService.updateUserByAdmin(1, { name: 'Jean Dupont', phone: null });

        expect(userRepository.updateIdentity).toHaveBeenCalledWith(1, { name: 'Jean Dupont', email: currentUser.email, phone: null });
        expect(user.phone).toBeNull();
        expect(user).not.toHaveProperty('password_hash');
    });
});

describe('userService.deactivateUser / activateUser', () => {
    it("refuse que l'admin désactive son propre compte (409)", async () => {
        await expect(userService.deactivateUser(1, 1)).rejects.toMatchObject({ status: 409 });
        expect(userRepository.setActive).not.toHaveBeenCalled();
        expect(socketUtil.disconnectUser).not.toHaveBeenCalled();
    });

    it('refuse tant que des interventions sont à venir ou en cours (409)', async () => {
        interventionRepository.countActiveByUserId.mockResolvedValue(2);

        await expect(userService.deactivateUser(99, 1)).rejects.toMatchObject({ status: 409 });
        expect(userRepository.setActive).not.toHaveBeenCalled();
        expect(socketUtil.disconnectUser).not.toHaveBeenCalled();
    });

    it('désactive un compte sans intervention active', async () => {
        interventionRepository.countActiveByUserId.mockResolvedValue(0);
        userRepository.setActive.mockResolvedValue({ ...currentUser, is_active: false });

        const user = await userService.deactivateUser(99, 1);

        expect(userRepository.setActive).toHaveBeenCalledWith(1, false);
        expect(user.is_active).toBe(false);
        expect(socketUtil.disconnectUser).toHaveBeenCalledWith(1);
    });

    it('refuse de réactiver un compte supprimé (409)', async () => {
        userRepository.findById.mockResolvedValue({ ...currentUser, is_active: false, deleted_at: new Date() });

        await expect(userService.activateUser(1)).rejects.toMatchObject({ status: 409 });
        expect(userRepository.setActive).not.toHaveBeenCalled();
    });

    it('relance la génération des créneaux quand un technicien est réactivé', async () => {
        userRepository.findById.mockResolvedValue({ ...currentUser, is_active: false });
        userRepository.setActive.mockResolvedValue({ ...currentUser, is_active: true });

        const user = await userService.activateUser(1);

        expect(userRepository.setActive).toHaveBeenCalledWith(1, true);
        expect(slotGenerationService.syncSlotsInBackground).toHaveBeenCalledTimes(1);
        expect(user.is_active).toBe(true);
    });

    it("ne relance rien quand le compte réactivé n'est pas un technicien", async () => {
        userRepository.findById.mockResolvedValue({ ...currentUser, role: 'client', is_active: false });
        userRepository.setActive.mockResolvedValue({ ...currentUser, role: 'client', is_active: true });

        await userService.activateUser(1);

        expect(slotGenerationService.syncSlotsInBackground).not.toHaveBeenCalled();
    });
});