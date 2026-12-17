import { readFileSync } from 'node:fs';
import { z } from 'zod';
import * as schemas from '../utils/schemas.js';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

function toJsonSchema(schema) {
    const { $schema, ...jsonSchema } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
    return jsonSchema;
}

function queryParameters(schema) {
    const jsonSchema = toJsonSchema(schema);
    const required = new Set(jsonSchema.required ?? []);
    return Object.entries(jsonSchema.properties).map(([name, property]) => ({
        name,
        in: 'query',
        required: required.has(name),
        schema: property,
    }));
}

function jsonBody(schema) {
    return { required: true, content: { 'application/json': { schema: toJsonSchema(schema) } } };
}

function multipartBody(schema, field, { maxFiles, overrides = {} } = {}) {
    const jsonSchema = toJsonSchema(schema);
    const file = { type: 'string', format: 'binary', description: 'Image JPEG, PNG ou WebP, 5 Mo maximum' };
    const fileProperty = maxFiles ? { type: 'array', items: file, maxItems: maxFiles } : file;
    return {
        required: true,
        content: {
            'multipart/form-data': {
                schema: { ...jsonSchema, properties: { ...jsonSchema.properties, ...overrides, [field]: fileProperty } },
            },
        },
    };
}

const bikeYear = { year: { type: 'integer', minimum: 1900, description: "Jusqu'à l'année suivant l'année en cours" } };

const ref = name => ({ $ref: `#/components/schemas/${name}` });
const nullable = type => ({ type: [type, 'null'] });
const int = { type: 'integer' };
const str = { type: 'string' };
const bool = { type: 'boolean' };
const listOf = name => ({ type: 'array', items: ref(name) });

function object(properties, optional = []) {
    return {
        type: 'object',
        properties,
        required: Object.keys(properties).filter(key => !optional.includes(key)),
    };
}

function json(description, schema) {
    return { description, content: { 'application/json': { schema } } };
}

const wrap = (key, schema) => object({ [key]: schema });

const componentSchemas = {
    Error: object({
        error: str,
        code: { type: 'string', enum: ['PASSWORD_CHANGE_REQUIRED', 'TEMP_PASSWORD_EXPIRED', 'FEE_INACTIVE'] },
    }, ['code']),
    ValidationError: object({
        error: object({
            formErrors: { type: 'array', items: str },
            fieldErrors: { type: 'object', additionalProperties: { type: 'array', items: str } },
        }),
    }),
    Message: object({ message: str }),
    Money: { type: 'string', pattern: '^\\d+\\.\\d{2}$', description: 'Montant en euros renvoyé sous forme de texte', examples: ['35.00'] },
    Day: { type: 'string', format: 'date-time', description: 'Jour du créneau, à minuit UTC', examples: ['2026-12-08T00:00:00.000Z'] },
    Time: { type: 'string', pattern: '^\\d{2}:\\d{2}:\\d{2}$', examples: ['09:00:00'] },
    InterventionState: { type: 'string', enum: ['prochainement', 'en cours', 'terminée', 'annulée'] },
    BikeType: { type: ['string', 'null'], enum: ['VTT', 'VTC', 'Route', 'Ville', 'Pliant', 'BMX', 'Enfant', 'Cargo-Triporteur', null] },
    User: object({
        user_id: int,
        email: str,
        name: nullable('string'),
        role: { type: 'string', enum: ['client', 'technician', 'admin'] },
        phone: nullable('string'),
        picture: { ...nullable('string'), description: 'Chemin public, ex. /uploads/1700000000000-123.jpg' },
        is_active: bool,
        must_change_password: bool,
        is_deleted: bool,
    }),
    TechnicianAccount: object({
        user_id: int,
        email: str,
        name: nullable('string'),
        phone: nullable('string'),
        role: { type: 'string', enum: ['technician'] },
        picture: nullable('string'),
        is_active: bool,
        must_change_password: bool,
        temp_password_expires_at: { type: 'string', format: 'date-time' },
    }),
    TemporaryPassword: object({
        user: ref('TechnicianAccount'),
        temporaryPassword: { type: 'string', description: 'Mot de passe provisoire de 12 caractères, valable 72 heures, affiché une seule fois' },
    }),
    AuthResult: object({ token: { type: 'string', description: 'JWT valable 7 jours' }, user: ref('User') }),
    ClientSummary: object({
        user_id: int,
        email: str,
        name: nullable('string'),
        phone: nullable('string'),
        is_active: bool,
        is_deleted: bool,
        address_name: nullable('string'),
        zone_name: nullable('string'),
        bike_count: int,
    }),
    Address: object({
        address_id: int,
        address_name: str,
        city: nullable('string'),
        postal_code: nullable('string'),
        longitude: nullable('number'),
        latitude: nullable('number'),
        is_default: bool,
        zone_id: { ...nullable('integer'), description: 'null si l\'adresse est hors des zones desservies' },
        user_id: int,
        zone_name: { ...nullable('string'), description: 'Présent dans les listes uniquement' },
        zone_active: { ...nullable('boolean'), description: 'Présent dans les listes uniquement' },
    }, ['zone_name', 'zone_active']),
    GeocodeResult: object({ label: str, city: str, postcode: str, longitude: { type: 'number' }, latitude: { type: 'number' } }),
    Bike: object({
        bike_id: int,
        brand: nullable('string'),
        model: nullable('string'),
        year: nullable('integer'),
        bike_type: ref('BikeType'),
        is_electric: bool,
        photo: nullable('string'),
        user_id: int,
    }),
    Zone: object({
        zone_id: int,
        name: str,
        color: nullable('string'),
        latitude: nullable('number'),
        longitude: nullable('number'),
        geojson: { type: ['object', 'null'], description: 'Feature GeoJSON de type Polygon' },
        is_active: bool,
    }),
    ZoneTechnician: object({ user_id: int, name: nullable('string'), email: str }),
    Fee: object({
        fee_id: int,
        name_fee: str,
        price_fee: ref('Money'),
        description_forfait: nullable('string'),
        duration: { type: 'integer', description: 'Durée en minutes' },
        optional_title: nullable('string'),
        optional_price: { oneOf: [ref('Money'), { type: 'null' }] },
        optional_desc: nullable('string'),
        is_active: bool,
    }),
    Product: object({
        product_id: int,
        name: str,
        category: nullable('string'),
        description: nullable('string'),
        price: ref('Money'),
        image: nullable('string'),
        is_active: bool,
    }),
    AvailableSlot: object({
        slot_id: int,
        start_at: ref('Time'),
        ended_at: ref('Time'),
        available: { type: 'boolean', description: 'false si déjà réservé ou à moins de 2 heures' },
    }),
    Slot: object({ slot_id: int, day: ref('Day'), start_at: ref('Time'), ended_at: ref('Time'), fee_id: int, technician_id: int }),
    Intervention: object({
        intervention_id: int,
        state: ref('InterventionState'),
        total_price: ref('Money'),
        is_paid: bool,
        bike_id: nullable('integer'),
        slot_id: int,
        technician_id: nullable('integer'),
        client_id: int,
        address_id: int,
        zone_id: { type: 'integer', description: 'Renvoyé à la création uniquement' },
    }, ['zone_id']),
    InterventionSummary: {
        ...object({
            intervention_id: int,
            state: ref('InterventionState'),
            total_price: ref('Money'),
            is_paid: bool,
            day: ref('Day'),
            start_at: ref('Time'),
            ended_at: ref('Time'),
            name_fee: str,
            duration: int,
            zone_id: int,
            zone_name: str,
            address_name: str,
            city: nullable('string'),
            bike_id: nullable('integer'),
            bike_brand: nullable('string'),
            bike_model: nullable('string'),
            bike_type: ref('BikeType'),
            fee_id: int,
            zone_color: nullable('string'),
            geojson: { type: ['object', 'null'] },
            latitude: nullable('number'),
            longitude: nullable('number'),
            client_id: int,
            client_name: nullable('string'),
            technician_id: nullable('integer'),
            technician_name: nullable('string'),
            cancel_deadline: { type: ['string', 'null'], format: 'date-time', description: "Heure limite d'annulation en ligne par le client (début du créneau moins 2 h, heure de Paris) ; null si l'intervention n'est plus à venir" },
        }, ['bike_id', 'bike_brand', 'bike_model', 'bike_type', 'fee_id', 'zone_color', 'geojson', 'latitude', 'longitude', 'client_id', 'client_name', 'technician_id', 'technician_name', 'cancel_deadline']),
        description: 'Ligne de liste. Client : zone_color, geojson, latitude, longitude, technician_name, cancel_deadline. Technicien (jour) : zone_color, geojson, latitude, longitude. Technicien (historique) : client_id, client_name. Admin : bike_id, fee_id, client_id, client_name, technician_id, technician_name.',
    },
    InterventionPage: object({ interventions: listOf('InterventionSummary'), hasMore: bool }),
    InterventionPhoto: object({ photo_id: int, intervention_id: int, url: str, created_at: { type: 'string', format: 'date-time' } }, ['intervention_id']),
    InterventionMessage: object({
        message_id: int,
        intervention_id: int,
        user_id: { ...nullable('integer'), description: 'null pour un message automatique' },
        author_name: nullable('string'),
        author_role: { type: ['string', 'null'], enum: ['client', 'technician', 'admin', null] },
        system_event: { type: ['string', 'null'], enum: ['technician_changed', 'slot_changed', null], description: 'Type du message automatique, null pour un message écrit par une personne' },
        content: nullable('string'),
        photo_url: nullable('string'),
        created_at: { type: 'string', format: 'date-time' },
    }),
    InterventionMessagePage: object({ messages: listOf('InterventionMessage'), hasMore: bool, readOnly: { type: 'boolean', description: "true quand l'intervention est terminée ou annulée : plus personne ne peut écrire" } }),
    InterventionDetail: object({
        intervention_id: int,
        state: ref('InterventionState'),
        total_price: ref('Money'),
        is_paid: bool,
        bike_brand: nullable('string'),
        bike_model: nullable('string'),
        bike_type: ref('BikeType'),
        bike_year: nullable('integer'),
        is_electric: nullable('boolean'),
        fee_id: int,
        name_fee: str,
        price_fee: { ...ref('Money'), description: 'Prix du forfait au moment de la réservation' },
        duration: int,
        day: ref('Day'),
        start_at: ref('Time'),
        ended_at: ref('Time'),
        zone_id: int,
        zone_name: str,
        address_name: str,
        city: nullable('string'),
        postal_code: nullable('string'),
        latitude: nullable('number'),
        longitude: nullable('number'),
        client_name: nullable('string'),
        client_phone: nullable('string'),
        client_email: str,
        technician_name: nullable('string'),
        technician_phone: nullable('string'),
        technician_email: nullable('string'),
        products: {
            type: 'array',
            items: object({ product_id: int, name: str, category: nullable('string'), price: ref('Money'), quantity: int }),
        },
        photos: listOf('InterventionPhoto'),
    }),
    PlanningEntry: object({
        intervention_id: int,
        state: ref('InterventionState'),
        start: { type: 'string', description: 'Date et heure locales (Europe/Paris), sans fuseau', examples: ['2026-12-08T09:00:00'] },
        end: { type: 'string', examples: ['2026-12-08T09:45:00'] },
        name_fee: str,
        zone_id: int,
        zone_name: str,
        client_name: nullable('string'),
        technician_id: nullable('integer'),
        technician_name: nullable('string'),
        city: nullable('string'),
    }),
    Company: object({
        name: str,
        legal_form: str,
        share_capital: int,
        rcs_city: str,
        siret: str,
        address_line: str,
        postal_code: str,
        city: str,
        email: str,
        publication_director: str,
        host_name: str,
        host_address: str,
    }),
};

const errorResponses = {
    BadRequest: json('Requête invalide : identifiant, paramètres ou corps refusés', { oneOf: [ref('ValidationError'), ref('Error')] }),
    Unauthorized: json('Jeton absent, invalide, expiré ou révoqué, ou compte désactivé', ref('Error')),
    Forbidden: json('Rôle non autorisé, ou mot de passe provisoire à remplacer (code PASSWORD_CHANGE_REQUIRED)', ref('Error')),
    NotFound: json('Ressource introuvable ou n\'appartenant pas à l\'utilisateur', ref('Error')),
    Conflict: json('Conflit avec l\'état actuel des données', ref('Error')),
    PayloadTooLarge: json('Fichier de plus de 5 Mo', ref('Error')),
    UnprocessableEntity: json('Adresse introuvable dans la Base Adresse Nationale', ref('Error')),
    TooManyRequests: { description: 'Trop de requêtes : limite atteinte pour cette adresse IP' },
    BadGateway: json('Service de géocodage (Base Adresse Nationale) indisponible', ref('Error')),
};

const ROLE_LABELS = { client: 'client', technician: 'technicien', admin: 'administrateur' };

function describeAccess(roles) {
    if (roles === 'public') return 'Accès public.';
    if (roles === 'any') return 'Tout utilisateur connecté.';
    return `Rôle${roles.length > 1 ? 's' : ''} : ${roles.map(role => ROLE_LABELS[role]).join(', ')}.`;
}

const paths = {};

function route(method, path, spec) {
    const { operationId, tag, summary, description, roles, query, body, success, errors = [], allowPasswordChange = false } = spec;
    const pathParams = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
        name,
        in: 'path',
        required: true,
        schema: { type: 'integer', minimum: 1, maximum: 2147483647 },
    }));
    const isPublic = roles === 'public';
    const responses = { ...success };
    const codes = new Set(errors);
    if (pathParams.length || query || body) codes.add(400);
    if (!isPublic) codes.add(401);
    if (!isPublic && (!allowPasswordChange || roles !== 'any')) codes.add(403);
    const byCode = { 400: 'BadRequest', 401: 'Unauthorized', 403: 'Forbidden', 404: 'NotFound', 409: 'Conflict', 413: 'PayloadTooLarge', 422: 'UnprocessableEntity', 429: 'TooManyRequests', 502: 'BadGateway' };
    for (const code of [...codes].sort()) {
        responses[code] = { $ref: `#/components/responses/${byCode[code]}` };
    }
    paths[path] ??= {};
    paths[path][method] = {
        operationId,
        tags: [tag],
        summary,
        description: [describeAccess(roles), description].filter(Boolean).join('\n\n'),
        ...(isPublic ? { security: [] } : {}),
        ...(pathParams.length || query ? { parameters: [...pathParams, ...(query ? queryParameters(query) : [])] } : {}),
        ...(body ? { requestBody: body } : {}),
        responses,
    };
}

const ok = (description, schema) => ({ 200: json(description, schema) });
const created = (description, schema) => ({ 201: json(description, schema) });
const noContent = description => ({ 204: { description } });
const message = description => ok(description, ref('Message'));

route('get', '/health', {
    operationId: 'health', tag: 'Système', roles: 'public', summary: 'État de l\'API',
    description: 'Utilisé par le déploiement pour vérifier que l\'API répond et qu\'elle tourne sur le commit déployé (`version`, `unknown` hors image de prod).',
    success: ok('API disponible', object({ status: { type: 'string', enum: ['ok'] }, version: { type: 'string' } })),
});

route('post', '/auth/signup', {
    operationId: 'signup', tag: 'Authentification', roles: 'public', summary: 'Créer un compte client',
    description: 'L\'adresse doit être choisie parmi les suggestions de `/addresses/geocode` : elle est géocodée à nouveau et rattachée à sa zone. Limite : 20 requêtes par 15 minutes sur `/auth`.',
    body: jsonBody(schemas.signupSchema),
    success: created('Compte créé et connecté', ref('AuthResult')),
    errors: [409, 422, 429, 502],
});
route('post', '/auth/login', {
    operationId: 'login', tag: 'Authentification', roles: 'public', summary: 'Se connecter',
    description: 'Renvoie 403 `TEMP_PASSWORD_EXPIRED` si le mot de passe provisoire a expiré, 403 si le compte est désactivé.',
    body: jsonBody(schemas.loginSchema),
    success: ok('Connexion réussie', ref('AuthResult')),
    errors: [401, 403, 429],
});
route('post', '/auth/logout', {
    operationId: 'logout', tag: 'Authentification', roles: 'public', summary: 'Se déconnecter',
    description: 'Sans effet côté serveur : le client supprime son jeton.',
    success: message('Déconnexion confirmée'),
    errors: [429],
});
route('get', '/auth/me', {
    operationId: 'getCurrentUser', tag: 'Authentification', roles: 'any', allowPasswordChange: true, summary: 'Utilisateur connecté',
    description: 'Accessible même avec un mot de passe provisoire à remplacer.',
    success: ok('Utilisateur courant', wrap('user', ref('User'))),
    errors: [429],
});
route('put', '/auth/password', {
    operationId: 'changePassword', tag: 'Authentification', roles: 'any', allowPasswordChange: true, summary: 'Changer de mot de passe',
    description: 'Révoque les jetons émis avant le changement et renvoie un nouveau jeton. 403 `TEMP_PASSWORD_EXPIRED` si le mot de passe provisoire a expiré.',
    body: jsonBody(schemas.passwordChangeSchema),
    success: ok('Mot de passe changé', ref('AuthResult')),
    errors: [403, 404, 429],
});

route('get', '/users', {
    operationId: 'listUsers', tag: 'Utilisateurs', roles: ['admin'], summary: 'Lister les utilisateurs',
    description: 'Sans `limit`, renvoie tous les utilisateurs correspondants.',
    query: schemas.userListQuerySchema,
    success: ok('Utilisateurs', object({ users: listOf('User'), hasMore: bool })),
});
route('get', '/users/clients', {
    operationId: 'listClients', tag: 'Utilisateurs', roles: ['admin'], summary: 'Rechercher des clients',
    description: '`q` cherche dans le nom, l\'e-mail et le téléphone ; `address` dans l\'adresse, la ville et le code postal ; `zone_id` peut être répété.',
    query: schemas.clientListQuerySchema,
    success: ok('Page de clients', object({ total: int, clients: listOf('ClientSummary') })),
});
route('get', '/users/clients/{id}', {
    operationId: 'getClientDetails', tag: 'Utilisateurs', roles: ['admin'], summary: 'Fiche d\'un client',
    success: ok('Client, adresses et vélos', object({ client: ref('User'), addresses: listOf('Address'), bikes: listOf('Bike') })),
    errors: [404],
});
route('get', '/users/{id}/bikes', {
    operationId: 'listUserBikes', tag: 'Utilisateurs', roles: ['admin'], summary: 'Vélos d\'un utilisateur',
    success: ok('Vélos', wrap('bikes', listOf('Bike'))),
    errors: [404],
});
route('post', '/users/technicians', {
    operationId: 'createTechnician', tag: 'Utilisateurs', roles: ['admin'], summary: 'Créer un compte technicien',
    description: 'Réponse non mise en cache (`Cache-Control: no-store`) : elle contient le mot de passe provisoire.',
    body: jsonBody(schemas.technicianCreateSchema),
    success: created('Technicien créé', ref('TemporaryPassword')),
    errors: [409],
});
route('post', '/users/{id}/temporary-password', {
    operationId: 'regenerateTemporaryPassword', tag: 'Utilisateurs', roles: ['admin'], summary: 'Régénérer un mot de passe provisoire',
    description: 'Techniciens actifs uniquement. Révoque les sessions en cours du technicien.',
    success: ok('Nouveau mot de passe provisoire', ref('TemporaryPassword')),
    errors: [404, 409],
});
route('delete', '/users/account', {
    operationId: 'deleteAccount', tag: 'Utilisateurs', roles: ['client'], summary: 'Supprimer son compte (RGPD)',
    description: 'Anonymise le compte, annule les interventions à venir, supprime adresses, photos et fils de suivi de ses interventions. Refusé (409) si une intervention est en cours.',
    success: message('Compte supprimé'),
    errors: [404, 409],
});
route('put', '/users/me', {
    operationId: 'updateProfile', tag: 'Utilisateurs', roles: 'any', summary: 'Modifier son profil',
    description: '`currentPassword` est obligatoire avec `newPassword`. Photo de profil facultative dans le champ `picture`.',
    body: multipartBody(schemas.userUpdateSchema, 'picture'),
    success: ok('Profil mis à jour', wrap('user', ref('User'))),
    errors: [404, 409, 413],
});
route('put', '/users/{id}', {
    operationId: 'updateUserByAdmin', tag: 'Utilisateurs', roles: ['admin'], summary: 'Modifier l\'identité d\'un utilisateur',
    description: 'Au moins un champ. Clés inconnues refusées. Comptes supprimés non modifiables (409).',
    body: jsonBody(schemas.adminUserUpdateSchema),
    success: ok('Utilisateur modifié', wrap('user', ref('User'))),
    errors: [404, 409],
});
route('patch', '/users/{id}/deactivate', {
    operationId: 'deactivateUser', tag: 'Utilisateurs', roles: ['admin'], summary: 'Désactiver un compte',
    description: 'Refusé (409) sur son propre compte, sur un compte supprimé, ou tant que des interventions à venir ou en cours y sont liées. Le compte désactivé est déconnecté à sa requête suivante.',
    success: ok('Compte désactivé', wrap('user', ref('User'))),
    errors: [404, 409],
});
route('patch', '/users/{id}/activate', {
    operationId: 'activateUser', tag: 'Utilisateurs', roles: ['admin'], summary: 'Réactiver un compte',
    success: ok('Compte réactivé', wrap('user', ref('User'))),
    errors: [404, 409],
});

route('get', '/bikes/me', {
    operationId: 'getMyBikes', tag: 'Vélos', roles: ['client'], summary: 'Mes vélos',
    success: ok('Vélos du client', wrap('bikes', listOf('Bike'))),
});
route('post', '/bikes', {
    operationId: 'createBike', tag: 'Vélos', roles: ['client'], summary: 'Ajouter un vélo',
    description: 'Photo facultative dans le champ `photo`. `is_electric` vaut `"true"` ou `"false"`.',
    body: multipartBody(schemas.bikeSchema, 'photo', { overrides: bikeYear }),
    success: created('Vélo ajouté', wrap('bike', ref('Bike'))),
    errors: [413],
});
route('put', '/bikes/{id}', {
    operationId: 'updateBike', tag: 'Vélos', roles: ['client'], summary: 'Modifier un vélo',
    description: 'Les champs absents gardent leur valeur. Une nouvelle photo remplace l\'ancienne.',
    body: multipartBody(schemas.bikeSchema, 'photo', { overrides: bikeYear }),
    success: ok('Vélo modifié', wrap('bike', ref('Bike'))),
    errors: [404, 413],
});
route('delete', '/bikes/{id}', {
    operationId: 'deleteBike', tag: 'Vélos', roles: ['client'], summary: 'Supprimer un vélo',
    description: 'Refusé (409) si le vélo est lié à une intervention.',
    success: message('Vélo supprimé'),
    errors: [404, 409],
});

route('get', '/addresses/geocode', {
    operationId: 'geocode', tag: 'Adresses', roles: 'public', summary: 'Suggestions d\'adresses',
    description: 'Interroge la Base Adresse Nationale autour de Lyon et ne garde que le Rhône (codes postaux 69). Limite : 60 requêtes par 15 minutes.',
    query: z.object({ q: z.string().min(3) }),
    success: ok('Suggestions', listOf('GeocodeResult')),
    errors: [429, 502],
});
route('get', '/addresses/zone', {
    operationId: 'getZoneForPoint', tag: 'Adresses', roles: 'public', summary: 'Zone desservant un point',
    description: 'Limite : 60 requêtes par 15 minutes.',
    query: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
    success: ok('Zone trouvée, ou null hors zone', object({ zone_id: nullable('integer') })),
    errors: [429],
});
route('get', '/addresses/me', {
    operationId: 'getMyAddresses', tag: 'Adresses', roles: 'any', summary: 'Mes adresses',
    description: 'Adresse par défaut en premier.',
    success: ok('Adresses', wrap('addresses', listOf('Address'))),
});
route('post', '/addresses', {
    operationId: 'createAddress', tag: 'Adresses', roles: ['client'], summary: 'Ajouter une adresse',
    description: '10 adresses maximum. Le libellé doit venir des suggestions de `/addresses/geocode`. Limite : 60 requêtes par 15 minutes.',
    body: jsonBody(schemas.addressCreateSchema),
    success: created('Adresse ajoutée', wrap('address', ref('Address'))),
    errors: [409, 422, 429, 502],
});
route('put', '/addresses/{id}', {
    operationId: 'updateAddress', tag: 'Adresses', roles: ['client'], summary: 'Modifier une adresse',
    description: 'Limite : 60 requêtes par 15 minutes.',
    body: jsonBody(schemas.addressCreateSchema),
    success: ok('Adresse modifiée', wrap('address', ref('Address'))),
    errors: [404, 409, 422, 429, 502],
});
route('patch', '/addresses/{id}/default', {
    operationId: 'setDefaultAddress', tag: 'Adresses', roles: ['client'], summary: 'Choisir l\'adresse par défaut',
    success: ok('Nouvelle adresse par défaut', wrap('address', ref('Address'))),
    errors: [404, 409],
});
route('delete', '/addresses/{id}', {
    operationId: 'deleteAddress', tag: 'Adresses', roles: ['client'], summary: 'Supprimer une adresse',
    description: 'Refusé (409) pour la dernière adresse. Si l\'adresse par défaut est supprimée, la plus ancienne la remplace.',
    success: noContent('Adresse supprimée'),
    errors: [404, 409],
});

route('get', '/zones', {
    operationId: 'getAllZones', tag: 'Zones', roles: ['admin'], summary: 'Lister les zones',
    success: ok('Zones, actives et inactives', wrap('zones', listOf('Zone'))),
});
route('post', '/zones', {
    operationId: 'createZone', tag: 'Zones', roles: ['admin'], summary: 'Créer une zone',
    body: jsonBody(schemas.zoneSchema),
    success: created('Zone créée', wrap('zone', ref('Zone'))),
});
route('get', '/zones/{id}', {
    operationId: 'getZoneById', tag: 'Zones', roles: 'any', summary: 'Détail d\'une zone',
    success: ok('Zone', wrap('zone', ref('Zone'))),
    errors: [404],
});
route('put', '/zones/{id}', {
    operationId: 'updateZone', tag: 'Zones', roles: ['admin'], summary: 'Modifier une zone',
    description: 'Les interventions déjà réservées gardent leur zone d\'origine.',
    body: jsonBody(schemas.zoneSchema),
    success: ok('Zone modifiée', wrap('zone', ref('Zone'))),
    errors: [404],
});
route('delete', '/zones/{id}', {
    operationId: 'desactivateZone', tag: 'Zones', roles: ['admin'], summary: 'Désactiver une zone',
    success: message('Zone désactivée'),
    errors: [404],
});
route('patch', '/zones/{id}/activate', {
    operationId: 'activateZone', tag: 'Zones', roles: ['admin'], summary: 'Réactiver une zone',
    description: 'Rattache à la zone les adresses sans zone situées dans son polygone.',
    success: ok('Zone réactivée', object({ message: str, attached_addresses: { type: 'integer', description: 'Nombre d\'adresses rattachées' } })),
    errors: [404],
});
route('delete', '/zones/{id}/permanent', {
    operationId: 'deleteZone', tag: 'Zones', roles: ['admin'], summary: 'Supprimer définitivement une zone',
    description: 'Refusé (409) si des adresses ou des interventions y sont rattachées.',
    success: message('Zone supprimée'),
    errors: [404, 409],
});
route('get', '/zones/{id}/technicians', {
    operationId: 'getZoneTechnicians', tag: 'Zones', roles: ['admin'], summary: 'Techniciens d\'une zone',
    success: ok('Techniciens positionnés', wrap('technicians', listOf('ZoneTechnician'))),
    errors: [404],
});
route('post', '/zones/{id}/technicians', {
    operationId: 'assignTechnician', tag: 'Zones', roles: ['admin'], summary: 'Positionner un technicien',
    description: 'Sans effet si le technicien est déjà positionné. Lance la génération de ses créneaux en arrière-plan.',
    body: jsonBody(schemas.assignTechnicianSchema),
    success: message('Technicien positionné'),
    errors: [404],
});
route('delete', '/zones/{id}/technicians/{user_id}', {
    operationId: 'unassignTechnician', tag: 'Zones', roles: ['admin'], summary: 'Retirer un technicien d\'une zone',
    success: message('Technicien retiré'),
});

route('get', '/fees', {
    operationId: 'getAllActiveFees', tag: 'Forfaits', roles: 'public', summary: 'Forfaits proposés',
    description: 'Forfaits actifs, du moins cher au plus cher. Tableau renvoyé directement, sans enveloppe.',
    success: ok('Forfaits actifs', listOf('Fee')),
});
route('get', '/fees/admin', {
    operationId: 'getAllFees', tag: 'Forfaits', roles: ['admin'], summary: 'Tous les forfaits',
    success: ok('Forfaits actifs et inactifs', wrap('fees', listOf('Fee'))),
});
route('post', '/fees', {
    operationId: 'createFee', tag: 'Forfaits', roles: ['admin'], summary: 'Créer un forfait',
    description: 'Relance la génération des créneaux en arrière-plan : le forfait est réservable sans attendre la tâche planifiée de 3 h.',
    body: jsonBody(schemas.feeSchema),
    success: created('Forfait créé', wrap('fee', ref('Fee'))),
});
route('put', '/fees/{id}', {
    operationId: 'updateFee', tag: 'Forfaits', roles: ['admin'], summary: 'Modifier un forfait',
    description: 'Les interventions déjà réservées gardent leur prix. Relance la génération des créneaux en arrière-plan.',
    body: jsonBody(schemas.feeSchema),
    success: ok('Forfait modifié', wrap('fee', ref('Fee'))),
    errors: [404],
});
route('patch', '/fees/{id}/activate', {
    operationId: 'activateFee', tag: 'Forfaits', roles: ['admin'], summary: 'Réactiver un forfait',
    success: message('Forfait réactivé'),
    errors: [404],
});
route('delete', '/fees/{id}', {
    operationId: 'desactivateFee', tag: 'Forfaits', roles: ['admin'], summary: 'Désactiver un forfait',
    success: message('Forfait désactivé'),
    errors: [404],
});
route('delete', '/fees/{id}/permanent', {
    operationId: 'deleteFee', tag: 'Forfaits', roles: ['admin'], summary: 'Supprimer définitivement un forfait',
    description: 'Refusé (409) si une intervention l\'utilise ; supprime aussi ses créneaux.',
    success: message('Forfait supprimé'),
    errors: [404, 409],
});

route('get', '/products', {
    operationId: 'getAllActiveProducts', tag: 'Produits', roles: 'public', summary: 'Produits et services additionnels',
    description: 'Produits actifs, triés par catégorie puis nom. Tableau renvoyé directement, sans enveloppe.',
    success: ok('Produits actifs', listOf('Product')),
});
route('get', '/products/admin', {
    operationId: 'getAllProducts', tag: 'Produits', roles: ['admin'], summary: 'Tous les produits',
    success: ok('Produits actifs et inactifs', wrap('products', listOf('Product'))),
});
route('post', '/products', {
    operationId: 'createProduct', tag: 'Produits', roles: ['admin'], summary: 'Créer un produit',
    body: jsonBody(schemas.productSchema),
    success: created('Produit créé', wrap('product', ref('Product'))),
});
route('put', '/products/{id}', {
    operationId: 'updateProduct', tag: 'Produits', roles: ['admin'], summary: 'Modifier un produit',
    body: jsonBody(schemas.productSchema),
    success: ok('Produit modifié', wrap('product', ref('Product'))),
    errors: [404],
});
route('patch', '/products/{id}/activate', {
    operationId: 'activateProduct', tag: 'Produits', roles: ['admin'], summary: 'Réactiver un produit',
    success: message('Produit réactivé'),
    errors: [404],
});
route('delete', '/products/{id}', {
    operationId: 'desactivateProduct', tag: 'Produits', roles: ['admin'], summary: 'Désactiver un produit',
    success: message('Produit désactivé'),
    errors: [404],
});
route('delete', '/products/{id}/permanent', {
    operationId: 'deleteProduct', tag: 'Produits', roles: ['admin'], summary: 'Supprimer définitivement un produit',
    description: 'Refusé (409) si une intervention l\'utilise.',
    success: message('Produit supprimé'),
    errors: [404, 409],
});

route('get', '/slots', {
    operationId: 'getSlots', tag: 'Créneaux', roles: 'any', summary: 'Créneaux d\'un jour',
    description: 'Un créneau par horaire, pris parmi les techniciens actifs positionnés sur la zone (le moins chargé du jour en priorité).',
    query: schemas.slotQuerySchema,
    success: ok('Créneaux', wrap('slots', listOf('AvailableSlot'))),
});
route('get', '/slots/settings', {
    operationId: 'getSettings', tag: 'Créneaux', roles: 'any', summary: 'Réglages de réservation',
    success: ok('Horizon de réservation', object({ horizon_days: { type: 'integer', description: 'Nombre de jours réservables à l\'avance' } })),
});
route('post', '/slots', {
    operationId: 'createSlot', tag: 'Créneaux', roles: ['admin'], summary: 'Créer un créneau à la main',
    description: 'Le technicien doit être actif et positionné sur une zone active ; le créneau ne doit pas en chevaucher un autre.',
    body: jsonBody(schemas.createSlotSchema),
    success: created('Créneau créé', wrap('slot', ref('Slot'))),
    errors: [404, 409],
});
route('delete', '/slots/{id}', {
    operationId: 'deleteSlot', tag: 'Créneaux', roles: ['admin'], summary: 'Supprimer un créneau',
    description: 'Refusé (409) si une intervention y est liée.',
    success: noContent('Créneau supprimé'),
    errors: [404, 409],
});

route('post', '/interventions', {
    operationId: 'createIntervention', tag: 'Interventions', roles: ['client'], summary: 'Réserver une intervention',
    description: 'Le créneau doit être libre et à plus de 2 heures, proposé dans la zone de l\'adresse. 409 `FEE_INACTIVE` si le forfait n\'est plus proposé ; 409 aussi si le créneau vient d\'être pris.',
    body: jsonBody(schemas.createInterventionSchema),
    success: created('Intervention réservée', wrap('intervention', ref('Intervention'))),
    errors: [404, 409],
});
route('post', '/interventions/{id}/photos', {
    operationId: 'addPhotos', tag: 'Interventions', roles: ['client', 'technician'], summary: 'Ajouter des photos',
    description: '6 photos maximum par envoi, champ `photos`. Client : intervention à venir ou en cours ; technicien : en cours. Chaque photo est aussi ajoutée au fil de suivi. Les fichiers sont supprimés si la requête échoue.',
    body: multipartBody(z.object({}), 'photos', { maxFiles: 6 }),
    success: created('Photos enregistrées', wrap('photos', listOf('InterventionPhoto'))),
    errors: [404, 409, 413],
});
route('get', '/interventions/{id}/messages', {
    operationId: 'getInterventionMessages', tag: 'Interventions', roles: ['client', 'technician', 'admin'], summary: 'Fil de suivi',
    description: 'Messages et photos du fil, du plus ancien au plus récent : les `limit` derniers, ou ceux qui précèdent `before` (identifiant de message). Client et technicien : leurs interventions uniquement (404 sinon). Le texte s\'envoie par Socket.io (`message:send`), les photos par `POST /interventions/{id}/photos`. Une fois l\'intervention terminée ou annulée, le fil est en lecture seule pour tous (`readOnly`), administrateur compris.',
    query: schemas.interventionMessagesQuerySchema,
    success: ok('Page de messages', ref('InterventionMessagePage')),
    errors: [404],
});
route('get', '/interventions/me', {
    operationId: 'getMyInterventions', tag: 'Interventions', roles: ['client'], summary: 'Mes interventions',
    query: schemas.myInterventionsQuerySchema,
    success: ok('Page d\'interventions', ref('InterventionPage')),
});
route('get', '/interventions/today', {
    operationId: 'getTodayForTechnician', tag: 'Interventions', roles: ['technician'], summary: 'Tournée du jour',
    description: 'Interventions non annulées du jour, par heure de début.',
    success: ok('Interventions du jour', wrap('interventions', listOf('InterventionSummary'))),
});
route('get', '/interventions/history', {
    operationId: 'getHistoryForTechnician', tag: 'Interventions', roles: ['technician'], summary: 'Historique du technicien',
    description: 'Interventions des jours passés.',
    query: schemas.technicianHistoryQuerySchema,
    success: ok('Page d\'interventions', ref('InterventionPage')),
});
route('get', '/interventions', {
    operationId: 'getAllInterventions', tag: 'Interventions', roles: ['admin'], summary: 'Toutes les interventions',
    query: schemas.adminInterventionsQuerySchema,
    success: ok('Page d\'interventions', ref('InterventionPage')),
});
route('get', '/interventions/planning', {
    operationId: 'getPlanning', tag: 'Interventions', roles: ['admin'], summary: 'Planning',
    description: 'Interventions non annulées de `start` inclus à `end` exclu ; `end` doit suivre `start`, 42 jours maximum.',
    query: schemas.planningQuerySchema,
    success: ok('Interventions de la période', wrap('interventions', listOf('PlanningEntry'))),
});
route('get', '/interventions/{id}', {
    operationId: 'getInterventionDetail', tag: 'Interventions', roles: ['technician', 'client', 'admin'], summary: 'Détail d\'une intervention',
    description: 'Client et technicien : leurs interventions uniquement (404 sinon).',
    success: ok('Intervention, produits et photos', wrap('intervention', ref('InterventionDetail'))),
    errors: [404],
});
route('patch', '/interventions/{id}/start', {
    operationId: 'startIntervention', tag: 'Interventions', roles: ['technician'], summary: 'Démarrer une intervention',
    description: 'Passe de « prochainement » à « en cours ».',
    success: ok('Intervention démarrée', wrap('intervention', ref('Intervention'))),
    errors: [404, 409],
});
route('patch', '/interventions/{id}/complete', {
    operationId: 'completeIntervention', tag: 'Interventions', roles: ['technician'], summary: 'Terminer une intervention',
    description: 'Passe de « en cours » à « terminée » avec le prix final.',
    body: jsonBody(schemas.completeInterventionSchema),
    success: ok('Intervention terminée', wrap('intervention', ref('Intervention'))),
    errors: [404, 409],
});
route('patch', '/interventions/{id}/reassign', {
    operationId: 'reassignIntervention', tag: 'Interventions', roles: ['admin'], summary: 'Réassigner une intervention',
    description: 'Le nouveau créneau doit être libre, du même forfait, et son technicien positionné sur la zone du rendez-vous. Un message automatique est ajouté au fil (`technician_changed` ou `slot_changed`) ; l\'ancien technicien ne reçoit plus les messages du fil.',
    body: jsonBody(schemas.reassignInterventionSchema),
    success: ok('Intervention réassignée', wrap('intervention', ref('Intervention'))),
    errors: [404, 409],
});
route('patch', '/interventions/{id}/cancel', {
    operationId: 'cancelIntervention', tag: 'Interventions', roles: ['client', 'technician', 'admin'], summary: 'Annuler une intervention',
    description: 'Client : intervention à venir, au plus tard 2 heures avant le début du créneau (heure de Paris, CGV) ; passé ce délai, 409 avec l\'e-mail de la société. Technicien et administrateur : à venir ou en cours, sans délai ; un message est alors envoyé dans le chat de l\'intervention.',
    success: ok('Intervention annulée', wrap('intervention', ref('Intervention'))),
    errors: [404, 409],
});

route('get', '/company', {
    operationId: 'getCompany', tag: 'Société', roles: 'public', summary: 'Informations légales',
    description: 'Mentions légales affichées dans le pied de page. Mise en cache 5 minutes.',
    success: ok('Société', wrap('company', ref('Company'))),
    errors: [404],
});
route('put', '/company', {
    operationId: 'updateCompany', tag: 'Société', roles: ['admin'], summary: 'Modifier les informations légales',
    description: 'Tous les champs sont obligatoires. Clés inconnues refusées.',
    body: jsonBody(schemas.companyUpdateSchema),
    success: ok('Société modifiée', wrap('company', ref('Company'))),
    errors: [404],
});

const SOCKET_DESCRIPTION = `## Chat temps réel (Socket.io)

Connexion sur l'origine de l'API avec \`auth: { token }\` (même JWT que l'API REST).

| Sens | Événement | Contenu |
|------|-----------|---------|
| client → serveur | \`join:intervention\` | \`{ intervention_id }\` : rejoint le salon si l'utilisateur a accès à l'intervention |
| client → serveur | \`message:send\` | \`{ intervention_id, content?, photo_url? }\` |
| serveur → clients | \`message:new\` | \`{ user_id, intervention_id, content, photo_url, created_at }\` |
| serveur → client | \`error\` | \`{ message }\` : accès refusé ou erreur |

Les messages ne sont pas enregistrés en base.`;

export function buildOpenApiDocument() {
    return {
        openapi: '3.1.0',
        info: {
            title: "HomeCycl'Home API",
            version,
            description: `API REST de réservation de réparations de vélos à domicile.\n\nCe fichier est généré par \`npm run openapi\` : ne pas le modifier à la main. Corps et paramètres de requête viennent des schémas zod de \`src/utils/schemas.js\`.\n\nErreurs : \`{ "error": "message" }\`, avec parfois \`code\` ; erreurs de validation : \`{ "error": { "formErrors": [], "fieldErrors": {} } }\`.\n\n${SOCKET_DESCRIPTION}`,
        },
        servers: [{ url: '/api/v1' }],
        tags: ['Système', 'Authentification', 'Utilisateurs', 'Vélos', 'Adresses', 'Zones', 'Forfaits', 'Produits', 'Créneaux', 'Interventions', 'Société'].map(name => ({ name })),
        security: [{ bearerAuth: [] }],
        paths,
        components: {
            securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
            schemas: componentSchemas,
            responses: errorResponses,
        },
    };
}