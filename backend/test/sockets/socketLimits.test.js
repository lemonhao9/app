import { describe, it, expect } from 'vitest';
import { RateLimiterRes } from 'rate-limiter-flexible';
import { joinLimiter, messageLimiter } from '../../src/sockets/socketLimits.js';

async function consumeTimes(limiter, key, times) {
    for (let i = 0; i < times; i++) await limiter.consume(key);
}

describe('limites du temps réel', () => {
    it("accepte 20 messages par minute et par utilisateur, puis refuse en donnant le délai", async () => {
        await consumeTimes(messageLimiter, 'test-message-1', 20);

        const refusal = await messageLimiter.consume('test-message-1').catch(err => err);

        expect(refusal).toBeInstanceOf(RateLimiterRes);
        expect(refusal.msBeforeNext).toBeGreaterThan(0);
        expect(refusal.msBeforeNext).toBeLessThanOrEqual(60000);
    });

    it("compte chaque utilisateur à part", async () => {
        await consumeTimes(messageLimiter, 'test-message-2', 20);

        await expect(messageLimiter.consume('test-message-3')).resolves.toBeDefined();
    });

    it("accepte 30 entrées dans une room par minute, séparément des messages", async () => {
        await consumeTimes(messageLimiter, 'test-shared', 20);
        await consumeTimes(joinLimiter, 'test-shared', 30);

        await expect(joinLimiter.consume('test-shared')).rejects.toBeInstanceOf(RateLimiterRes);
    });
});