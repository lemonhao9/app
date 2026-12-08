import * as slotService from '../services/slotService.js';
import { BOOKING_HORIZON_DAYS } from '../utils/booking.js';
import { slotQuerySchema, createSlotSchema } from '../utils/schemas.js';
import { sendValidationError } from '../utils/validation.js';

export async function getSlots(req, res, next) {
    const parsed = slotQuerySchema.safeParse(req.query);
    if (!parsed.success) {
        return sendValidationError(res, parsed.error);
    }
    try {
        const slots = await slotService.getAvailableSlots(parsed.data);
        res.json({ slots });
    } catch (err) {
        next(err);
    }
}

export async function createSlot(req, res, next) {
    const parsed = createSlotSchema.safeParse(req.body);
    if (!parsed.success) {
        return sendValidationError(res, parsed.error);
    }
    try {
        const slot = await slotService.createSlot(parsed.data);
        res.status(201).json({ slot });
    } catch (err) {
        next(err);
    }
}

export async function deleteSlot(req, res, next) {
    try {
        await slotService.deleteSlot(Number(req.params.id));
        res.status(204).send();
    } catch (err) {
        next(err);
    }
}

export function getSettings(req, res) {
    res.json({ horizon_days: BOOKING_HORIZON_DAYS });
}