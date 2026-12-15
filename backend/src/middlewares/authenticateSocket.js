import jwt from 'jsonwebtoken';
import * as userRepository from '../repositories/userRepository.js';
import { isTokenRevoked } from './authenticate.js';

export function sessionError(user, token, now = Date.now()) {
  if (!user || !user.is_active) return 'Compte introuvable ou désactivé';
  if (isTokenRevoked(user, token)) return 'Session expirée : veuillez vous reconnecter';
  if (typeof token.exp === 'number' && token.exp * 1000 <= now) return 'Session expirée : veuillez vous reconnecter';
  if (user.must_change_password) return 'Changement du mot de passe provisoire requis';
  return null;
}

export async function authenticateSocket(socket, next) {
  const token = socket.handshake.auth?.token;
  if (!token) {
    return next(new Error('Token Socket.io manquant'));
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return next(new Error('Token Socket.io invalide ou expiré'));
  }

  try {
    const user = await userRepository.findById(payload.userId);
    const error = sessionError(user, payload);
    if (error) {
      return next(new Error(error));
    }
    socket.data.userId = user.user_id;
    socket.data.role = user.role;
    socket.data.token = { iat: payload.iat, exp: payload.exp };
    next();
  } catch {
    next(new Error('Une erreur est survenue'));
  }
}