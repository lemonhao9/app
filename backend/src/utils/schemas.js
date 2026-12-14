import { z } from "zod";

z.config(z.locales.fr());

export const userSchema = z.object({
    email: z.email(),
    password: z.string().min(8, "Le mot de passe doit contenir au moins 8 caractères"),
    name: z.string().min(1).max(255, "Le nom ne peut dépasser 255 caractères"),
});

export const loginSchema = z.object({
    email: z.email(),
    password: z.string().min(1),
});

export const signupSchema = userSchema.extend({
    phone: z.string().trim().min(1).max(20).optional(),
    address: z.object({
        label: z.string().trim().min(1).max(255),
    }),
});

export const bikeSchema = z.object({
    brand: z.string().trim().min(1).max(255).optional(),
    model: z.string().trim().min(1).max(255).optional(),
    year: z.coerce.number().int().min(1900).max(new Date().getFullYear() + 1).optional(),
    bike_type: z.enum(['VTT', 'VTC', 'Route', 'Ville', 'Pliant', 'BMX', 'Enfant', 'Cargo-Triporteur']).optional(),
    is_electric: z.enum(['true', 'false']).transform(val => val === 'true').optional(),
});

export const userUpdateSchema = z.object({
    name: z.string().min(1).max(255, "Le nom ne peut dépasser 255 caractères").optional(),
    phone: z.string().trim().min(1).max(20).optional(),
    email: z.string().trim().pipe(z.email()).optional(),
    currentPassword: z.string().min(1).optional(),
    newPassword: z.string().min(8, "Le mot de passe doit contenir au moins 8 caractères").optional(),
}).refine(data => !data.newPassword || !!data.currentPassword, {
    message: "L'ancien mot de passe est requis pour changer de mot de passe",
    path: ['currentPassword'],
});


export const zoneSchema = z.object({
    name: z.string().min(1).max(255),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    geojson: z.looseObject({
        type: z.literal('Feature'),
        geometry: z.object({
            type: z.literal('Polygon'),
            coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))),
        }),
    }),

});

export const assignTechnicianSchema = z.object({
    userId: z.number().int().positive(),
});

export const createInterventionSchema = z.object({
    bike_id: z.coerce.number().int().positive(),
    slot_id: z.coerce.number().int().positive(),
    address_id: z.coerce.number().int().positive(),
    product_ids: z.array(z.coerce.number().int().positive()).default([]),
});

export const completeInterventionSchema = z.object({
    total_price: z.coerce.number().positive(),
    is_paid: z.boolean(),
});

export const myInterventionsQuerySchema = z.object({
    sort: z.enum(['asc', 'desc']).default('desc'),
    limit: z.coerce.number().int().positive().max(50).default(6),
    offset: z.coerce.number().int().nonnegative().default(0),
});

export const technicianHistoryQuerySchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    zone_id: z.coerce.number().int().positive().optional(),
    client_id: z.coerce.number().int().positive().optional(),
    sort: z.enum(['asc', 'desc']).default('desc'),
    limit: z.coerce.number().int().positive().max(50).default(6),
    offset: z.coerce.number().int().nonnegative().default(0),
});

export const adminInterventionsQuerySchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    start_at: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
    zone_id: z.coerce.number().int().positive().optional(),
    client_id: z.coerce.number().int().positive().optional(),
    bike_id: z.coerce.number().int().positive().optional(),
    fee_id: z.coerce.number().int().positive().optional(),
    sort: z.enum(['asc', 'desc']).default('desc'),
    limit: z.coerce.number().int().positive().max(50).default(6),
    offset: z.coerce.number().int().nonnegative().default(0),
});

export const reassignInterventionSchema = z.object({
    slot_id: z.coerce.number().int().positive(),
});

export const feeSchema = z.object({
    name_fee: z.string().trim().min(1).max(255),
    price_fee: z.coerce.number().positive().max(9999.99),
    duration: z.coerce.number().int().positive().max(480),
    description_forfait: z.string().max(2000).optional(),
    optional_title: z.string().max(255).optional(),
    optional_price: z.coerce.number().positive().max(9999.99).optional(),
    optional_desc: z.string().max(2000).optional(),
});

export const productSchema = z.object({
    name: z.string().trim().min(1).max(255),
    category: z.enum(['produit', 'service']),
    description: z.string().max(2000).optional(),
    price: z.coerce.number().positive().max(9999.99),
});

export const addressCreateSchema = z.object({
    label: z.string().trim().min(3).max(255),
});

export const userListQuerySchema = z.object({
    role: z.enum(['client', 'technician', 'admin']).optional(),
    q: z.string().trim().max(100).optional().transform(v => v || undefined),
    limit: z.coerce.number().int().positive().max(50).optional(),
    offset: z.coerce.number().int().min(0).default(0),
});

export const slotQuerySchema = z.object({
    zone_id: z.coerce.number().int().positive(),
    fee_id: z.coerce.number().int().positive(),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const createSlotSchema = z.object({
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    start_at: z.string().regex(/^\d{2}:\d{2}:\d{2}$/),
    ended_at: z.string().regex(/^\d{2}:\d{2}:\d{2}$/),
    fee_id: z.coerce.number().int().positive(),
    technician_id: z.coerce.number().int().positive(),
});

export const technicianCreateSchema = z.object({
    email: z.string().trim().pipe(z.email()),
    name: z.string().trim().min(1).max(255),
    phone: z.string().trim().min(1).max(20).optional(),
});

export const passwordChangeSchema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8, "Le mot de passe doit contenir au moins 8 caractères"),
});

export const adminUserUpdateSchema = z.strictObject({
    name: z.string().trim().min(1).max(255).optional(),
    email: z.string().trim().max(255).pipe(z.email()).optional(),
    phone: z.string().trim().max(20).transform(v => v || null).nullable().optional(),
}).refine(data => Object.keys(data).length > 0, {
    message: 'Aucune donnée à modifier',
});

export const planningQuerySchema = z.object({
    start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    technician_id: z.coerce.number().int().positive().optional(),
    zone_id: z.coerce.number().int().positive().optional(),
}).refine(data => data.end > data.start, {
    message: 'La date de fin doit suivre la date de début',
    path: ['end'],
}).refine(data => (Date.parse(data.end) - Date.parse(data.start)) / 86_400_000 <= 42, {
    message: 'Période limitée à 42 jours',
    path: ['end'],
});

const toArray = value => (value === undefined || value === '' ? undefined : [].concat(value));

export const clientListQuerySchema = z.strictObject({
    status: z.enum(['active', 'inactive', 'deleted']).optional(),
    q: z.string().trim().max(100).optional().transform(v => v || undefined),
    address: z.string().trim().max(100).optional().transform(v => v || undefined),
    zone_id: z.preprocess(toArray, z.array(z.coerce.number().int().positive()).max(50).optional()),
    limit: z.coerce.number().int().positive().max(50).default(20),
    offset: z.coerce.number().int().min(0).default(0),
});

const requiredText = max => z.string().trim().min(1, 'Champ obligatoire').max(max, `${max} caractères maximum`);

export const companyUpdateSchema = z.strictObject({
    name: requiredText(100),
    legal_form: requiredText(50),
    share_capital: z.number().int('Montant entier en euros').min(0).max(1_000_000_000),
    rcs_city: requiredText(100),
    siret: z.string().transform(v => v.replace(/\s/g, '')).pipe(z.string().regex(/^\d{14}$/, 'Le SIRET doit contenir 14 chiffres')),
    address_line: requiredText(255),
    postal_code: z.string().trim().regex(/^\d{5}$/, 'Code postal à 5 chiffres'),
    city: requiredText(100),
    email: z.string().trim().max(255).pipe(z.email('Adresse e-mail invalide')), publication_director: requiredText(255),
    host_name: requiredText(255),
    host_address: requiredText(255),
});


const interventionId = z.number().int().positive().max(2147483647);

export const interventionMessagesQuerySchema = z.object({
    before: z.coerce.number().int().positive().max(2147483647).optional(),
    limit: z.coerce.number().int().positive().max(100).default(50),
});

export const socketJoinSchema = z.strictObject({
    intervention_id: interventionId,
});

export const socketMessageSchema = z.strictObject({
    intervention_id: interventionId,
    content: z.string()
        .trim()
        .min(1, 'Le message est vide')
        .max(2000, 'Le message ne peut dépasser 2000 caractères')
        .regex(/^[^\u0000]*$/, 'Le message contient un caractère non autorisé'),
});