import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { initSocket } from './utils/socket.js';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { errorHandler } from './middlewares/errorHandler.js';
import { authenticateSocket } from './middlewares/authenticateSocket.js';
import router from './routes/index.js';
import path from 'node:path';
import { registerInterventionHandlers } from './sockets/interventionSocket.js';
import { startSlotScheduler } from './services/slotScheduler.js';

const app = express();
const httpServer = createServer(app);

app.set('trust proxy', 1);

const io = initSocket(httpServer);

app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173' }));
app.use(express.json());

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 20),
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/v1/auth', authLimiter);

app.use('/api/v1', router);

app.use('/uploads', express.static(path.join(process.cwd(), 'uploads'), {
  setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
}));

app.use(errorHandler);

io.use(authenticateSocket);

io.on('connection', registerInterventionHandlers);

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`API démarrée sur le port ${PORT}`);
  startSlotScheduler();
});

export { io };
