import { Router } from 'express';
import * as interventionController from '../controllers/interventionController.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { uploadImages } from '../middlewares/upload.js';
import { validateIdParam } from '../middlewares/validateIdParam.js';

const router = Router();

router.param('id', validateIdParam);
router.post('/', authenticate, authorize('client'), interventionController.createIntervention);
router.post('/:id/photos', authenticate, authorize('client', 'technician'), uploadImages('photos', 6), interventionController.addPhotos);
router.get('/:id/messages', authenticate, authorize('client', 'technician', 'admin'), interventionController.getInterventionMessages);
router.get('/me', authenticate, authorize('client'), interventionController.getMyInterventions);
router.get('/today', authenticate, authorize('technician'), interventionController.getTodayForTechnician);
router.get('/history', authenticate, authorize('technician'), interventionController.getHistoryForTechnician);
router.get('/', authenticate, authorize('admin'), interventionController.getAllInterventions)
router.get('/planning', authenticate, authorize('admin'), interventionController.getPlanning);
router.get('/:id', authenticate, authorize('technician', 'client', 'admin'), interventionController.getInterventionDetail);    
router.patch('/:id/start', authenticate, authorize('technician'), interventionController.startIntervention);
router.patch('/:id/complete', authenticate, authorize('technician'), interventionController.completeIntervention);
router.patch('/:id/reassign', authenticate, authorize('admin'), interventionController.reassignIntervention);
router.patch('/:id/cancel', authenticate, authorize('client', 'technician', 'admin'), interventionController.cancelIntervention);

export default router;