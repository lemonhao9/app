import * as interventionService from '../services/interventionService.js';
import * as messageService from '../services/messageService.js';
import { createInterventionSchema, completeInterventionSchema, myInterventionsQuerySchema, technicianHistoryQuerySchema, adminInterventionsQuerySchema, reassignInterventionSchema, planningQuerySchema, interventionMessagesQuerySchema } from '../utils/schemas.js';
import { sendValidationError } from '../utils/validation.js';

export async function createIntervention(req, res, next) {
    const parsed = createInterventionSchema.safeParse(req.body);
    if (!parsed.success) {
        return sendValidationError(res, parsed.error);
    }
    try {
        const intervention = await interventionService.createIntervention(req.user.userId, parsed.data);
        res.status(201).json({ intervention });
    } catch (err) {
        next(err);
    }
}

export async function addPhotos(req, res, next) {
    try {
        const photos = await interventionService.addPhotos(req.user.userId, req.user.role, Number(req.params.id), req.files ?? []);
        res.status(201).json({ photos });
    } catch (err) {
        next(err);
    }
}

export async function getInterventionMessages(req, res, next) {
    const parsed = interventionMessagesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
        return sendValidationError(res, parsed.error);
    }
    try {
        const page = await messageService.getMessages(req.user.userId, req.user.role, Number(req.params.id), parsed.data);
        res.json(page);
    } catch (err) {
        next(err);
    }
}

export async function cancelIntervention(req, res, next) {
    try {
        const intervention = await interventionService.cancelIntervention(req.user.userId, req.user.role, Number(req.params.id));
        res.json({ intervention });
    } catch (err) {
        next(err);
    }
}

export async function getMyInterventions(req, res, next) {
    const parsed = myInterventionsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
        return sendValidationError(res, parsed.error);
    }
    try {
        const result = await interventionService.getMyInterventions(req.user.userId, parsed.data);
        res.json(result);
    } catch (err) {
        next(err);
    }
}

export async function getTodayForTechnician(req, res, next) {
    try {
        const interventions = await interventionService.getTodayForTechnician(req.user.userId);
        res.json({ interventions });
    } catch (err) {
        next(err);
    }
}

export async function getInterventionDetail(req, res, next) {
    try {
        const intervention = await interventionService.getInterventionDetail(req.user.userId, req.user.role, Number(req.params.id));
        res.json({ intervention });
    } catch (err) {
        next(err);
    }
}

export async function startIntervention(req, res, next) {
    try {
        const intervention = await interventionService.startIntervention(req.user.userId, Number(req.params.id));
        res.json({ intervention });
    } catch (err) {
        next(err);
    }
}

export async function completeIntervention(req, res, next) {
    const parsed = completeInterventionSchema.safeParse(req.body);
    if (!parsed.success) {
        return sendValidationError(res, parsed.error);
    }
    try {
        const intervention = await interventionService.completeIntervention(req.user.userId, Number(req.params.id), parsed.data);
        res.json({ intervention });
    } catch (err) {
        next(err);
    }
}

export async function getHistoryForTechnician(req, res, next) {
    const parsed = technicianHistoryQuerySchema.safeParse(req.query);
    if (!parsed.success) {
        return sendValidationError(res, parsed.error);
    }
    try {
        const result = await interventionService.getHistoryForTechnician(req.user.userId, parsed.data);
        res.json(result);
    } catch (err) {
        next(err);
    }
}

export async function getAllInterventions(req, res, next) {
    const parsed = adminInterventionsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
        return sendValidationError(res, parsed.error);
    }
    try {
        const result = await interventionService.getAllInterventions(parsed.data);
        res.json(result);
    } catch (err) {
        next(err);
    }
}

export async function reassignIntervention(req, res, next) {
    const parsed = reassignInterventionSchema.safeParse(req.body);
    if (!parsed.success) {
        return sendValidationError(res, parsed.error);
    }
    try {
        const intervention = await interventionService.reassignIntervention(Number(req.params.id), parsed.data);
        res.json({ intervention });
    } catch (err) {
        next(err);
    }
}

export async function getPlanning(req, res, next) {
    const parsed = planningQuerySchema.safeParse(req.query);
    if (!parsed.success) {
        return sendValidationError(res, parsed.error);
    }
    try {
        const result = await interventionService.getPlanning(parsed.data);
        res.json(result);
    } catch (err) {
        next(err);
    }
}