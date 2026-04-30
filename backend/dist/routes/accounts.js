"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const app_1 = require("../app");
const router = (0, express_1.Router)();
// Get all accounts (with filters)
router.get('/', auth_1.authenticate, (0, auth_1.authorize)(['TELLER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const { customerId, branchId, status } = req.query;
        const where = {};
        if (customerId)
            where.customer_id = Number(customerId);
        if (branchId)
            where.branch_id = Number(branchId);
        if (status)
            where.status = status;
        const accounts = await app_1.prisma.account.findMany({
            where,
            include: {
                customer: { select: { first_name: true, last_name: true, email: true } },
                branch: { select: { branch_name: true, city: true } }
            }
        });
        res.json(accounts);
    }
    catch (error) {
        next(error);
    }
});
// Get account by ID
router.get('/:id', auth_1.authenticate, (0, auth_1.authorize)(['CUSTOMER', 'TELLER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const accountId = Number(req.params.id);
        const account = await app_1.prisma.account.findUnique({
            where: { account_id: accountId },
            include: {
                customer: { select: { first_name: true, last_name: true, email: true } },
                branch: { select: { branch_name: true, city: true } },
                cards: true
            }
        });
        if (!account) {
            return res.status(404).json({ error: 'Account not found' });
        }
        // Customers can only view their own accounts
        if (req.user?.role === 'CUSTOMER' && account.customer_id !== req.user.id) {
            return res.status(403).json({ error: 'Access denied' });
        }
        res.json(account);
    }
    catch (error) {
        next(error);
    }
});
// Get account balance
router.get('/:id/balance', auth_1.authenticate, (0, auth_1.authorize)(['CUSTOMER', 'TELLER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const accountId = Number(req.params.id);
        const account = await app_1.prisma.account.findUnique({
            where: { account_id: accountId },
            select: { balance: true, currency: true, status: true }
        });
        if (!account) {
            return res.status(404).json({ error: 'Account not found' });
        }
        // Customers can only view their own account balance
        const accountWithCustomer = await app_1.prisma.account.findUnique({
            where: { account_id: accountId },
            select: { customer_id: true }
        });
        if (req.user?.role === 'CUSTOMER' && accountWithCustomer?.customer_id !== req.user.id) {
            return res.status(403).json({ error: 'Access denied' });
        }
        res.json({
            accountId,
            balance: account.balance,
            currency: account.currency,
            status: account.status
        });
    }
    catch (error) {
        next(error);
    }
});
// Create new account
router.post('/', auth_1.authenticate, (0, auth_1.authorize)(['TELLER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const { customerId, branchId, accountNumber, accountType, currency = 'PKR' } = req.body;
        if (!customerId || !branchId || !accountNumber || !accountType) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        // Check if customer exists
        const customer = await app_1.prisma.customer.findUnique({ where: { customer_id: customerId } });
        if (!customer) {
            return res.status(404).json({ error: 'Customer not found' });
        }
        // Check if account number already exists
        const existingAccount = await app_1.prisma.account.findUnique({ where: { account_number: accountNumber } });
        if (existingAccount) {
            return res.status(400).json({ error: 'Account number already exists' });
        }
        const account = await app_1.prisma.account.create({
            data: {
                customer_id: customerId,
                branch_id: branchId,
                account_number: accountNumber,
                account_type: accountType,
                currency,
                status: 'ACTIVE'
            },
            include: {
                customer: { select: { first_name: true, last_name: true } },
                branch: { select: { branch_name: true } }
            }
        });
        res.status(201).json(account);
    }
    catch (error) {
        next(error);
    }
});
// Update account status
router.patch('/:id/status', auth_1.authenticate, (0, auth_1.authorize)(['TELLER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const accountId = Number(req.params.id);
        const { status } = req.body;
        if (!status || !['ACTIVE', 'INACTIVE', 'FROZEN', 'CLOSED'].includes(status)) {
            return res.status(400).json({ error: 'Valid status required (ACTIVE, INACTIVE, FROZEN, CLOSED)' });
        }
        const account = await app_1.prisma.account.update({
            where: { account_id: accountId },
            data: { status },
            include: {
                customer: { select: { first_name: true, last_name: true } }
            }
        });
        res.json(account);
    }
    catch (error) {
        next(error);
    }
});
exports.default = router;
