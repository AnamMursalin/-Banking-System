"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const client_1 = require("@prisma/client");
const ioredis_1 = __importDefault(require("ioredis"));
const router = (0, express_1.Router)();
const prisma = new client_1.PrismaClient();
const redis = new ioredis_1.default(process.env.REDIS_URL || 'redis://localhost:6379');
router.get('/health', async (req, res) => {
    const healthcheck = {
        status: 'ok',
        timestamp: new Date().toISOString(),
        services: {
            api: 'healthy',
            database: 'unhealthy',
            redis: 'unhealthy'
        }
    };
    try {
        // Check PostgreSQL
        await prisma.$queryRaw `SELECT 1`;
        healthcheck.services.database = 'healthy';
    }
    catch (error) {
        console.error('Database health check failed:', error);
    }
    try {
        // Check Redis
        await redis.ping();
        healthcheck.services.redis = 'healthy';
    }
    catch (error) {
        console.error('Redis health check failed:', error);
    }
    const isHealthy = Object.values(healthcheck.services).every(status => status === 'healthy');
    if (!isHealthy) {
        healthcheck.status = 'degraded';
    }
    res.status(isHealthy ? 200 : 503).json(healthcheck);
});
router.get('/ready', async (req, res) => {
    try {
        await prisma.$queryRaw `SELECT 1`;
        await redis.ping();
        res.status(200).json({ status: 'ready' });
    }
    catch (error) {
        res.status(503).json({ status: 'not ready', error: 'Dependencies unavailable' });
    }
});
exports.default = router;
