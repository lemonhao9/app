import { RateLimiterMemory } from 'rate-limiter-flexible';

export const messageLimiter = new RateLimiterMemory({ keyPrefix: 'socket-message', points: 20, duration: 60 });

export const joinLimiter = new RateLimiterMemory({ keyPrefix: 'socket-join', points: 30, duration: 60 });