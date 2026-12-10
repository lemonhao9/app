import { Router } from 'express';
import authRoutes from './auth.js';
import userRoutes from './users.js';
import bikeRoutes from './bikes.js';
import addressRoutes from './addresses.js';
import zoneRoutes from './zones.js';
import feeRoutes from './fees.js';
import slotRoutes from './slots.js';
import interventionRoutes from './interventions.js';
import productRoutes from './products.js';
import companyRoutes from './company.js';

const router = Router();

export const mounts = [
    ['/auth', authRoutes],
    ['/users', userRoutes],
    ['/bikes', bikeRoutes],
    ['/addresses', addressRoutes],
    ['/zones', zoneRoutes],
    ['/fees', feeRoutes],
    ['/slots', slotRoutes],
    ['/interventions', interventionRoutes],
    ['/products', productRoutes],
    ['/company', companyRoutes],
];

router.get('/health', function health(_req, res) {
    res.json({ status: 'ok', version: process.env.APP_VERSION ?? 'unknown' });
});

for (const [path, routes] of mounts) {
    router.use(path, routes);
}

export default router;
