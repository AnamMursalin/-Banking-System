"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const client_1 = require("@prisma/client");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
const prisma = new client_1.PrismaClient();
// Get all loans with filters
router.get('/', auth_1.authenticate, (0, auth_1.authorize)(['LOAN_OFFICER', 'BRANCH_MANAGER', 'ADMIN', 'AUDITOR']), async (req, res, next) => {
    try {
        const { customerId, branchId, status } = req.query;
        const where = {};
        if (customerId)
            where.customer_id = Number(customerId);
        if (branchId)
            where.branch_id = Number(branchId);
        if (status)
            where.status = status;
        const loans = await prisma.loan.findMany({
            where,
            include: {
                customer: { select: { first_name: true, last_name: true, email: true } },
                branch: { select: { branch_name: true, city: true } },
                approvedBy: { select: { first_name: true, last_name: true } }
            },
            orderBy: { loan_id: 'desc' }
        });
        res.json(loans);
    }
    catch (error) {
        next(error);
    }
});
// Get loan by ID
router.get('/:id', auth_1.authenticate, (0, auth_1.authorize)(['CUSTOMER', 'LOAN_OFFICER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const loanId = Number(req.params.id);
        const loan = await prisma.loan.findUnique({
            where: { loan_id: loanId },
            include: {
                customer: { select: { first_name: true, last_name: true, email: true } },
                branch: { select: { branch_name: true } },
                approvedBy: { select: { first_name: true, last_name: true } },
                repayments: { orderBy: { due_date: 'asc' } }
            }
        });
        if (!loan) {
            return res.status(404).json({ error: 'Loan not found' });
        }
        // Customers can only view their own loans
        if (req.user?.role === 'CUSTOMER') {
            const customer = await prisma.customer.findUnique({
                where: { customer_id: req.user.id }
            });
            if (loan.customer_id !== customer?.customer_id) {
                return res.status(403).json({ error: 'Access denied' });
            }
        }
        res.json(loan);
    }
    catch (error) {
        next(error);
    }
});
// Get loan repayments
router.get('/:id/repayments', auth_1.authenticate, (0, auth_1.authorize)(['CUSTOMER', 'LOAN_OFFICER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const loanId = Number(req.params.id);
        const repayments = await prisma.loanRepayment.findMany({
            where: { loan_id: loanId },
            orderBy: { due_date: 'asc' }
        });
        res.json(repayments);
    }
    catch (error) {
        next(error);
    }
});
// Apply for a loan (Customer)
router.post('/apply', auth_1.authenticate, (0, auth_1.authorize)(['CUSTOMER', 'TELLER', 'LOAN_OFFICER']), async (req, res, next) => {
    try {
        const { branchId, principalAmount, interestRate, tenureMonths, loanType } = req.body;
        if (!branchId || !principalAmount || !interestRate || !tenureMonths || !loanType) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        // Get customer ID from authenticated user
        const customer = await prisma.customer.findUnique({
            where: { customer_id: req.user?.id }
        });
        if (!customer) {
            return res.status(404).json({ error: 'Customer not found' });
        }
        const loan = await prisma.loan.create({
            data: {
                customer_id: customer.customer_id,
                branch_id: Number(branchId),
                principal_amount: principalAmount,
                interest_rate: interestRate,
                tenure_months: tenureMonths,
                loan_type: loanType,
                status: 'PENDING'
            },
            include: {
                customer: { select: { first_name: true, last_name: true } },
                branch: { select: { branch_name: true } }
            }
        });
        res.status(201).json({
            message: 'Loan application submitted successfully',
            loan
        });
    }
    catch (error) {
        next(error);
    }
});
// Approve loan (Loan Officer/Branch Manager/Admin)
router.post('/:id/approve', auth_1.authenticate, (0, auth_1.authorize)(['LOAN_OFFICER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const loanId = Number(req.params.id);
        const { disbursementDate, maturityDate } = req.body;
        // Use SERIALIZABLE isolation for concurrent approval
        const result = await prisma.$transaction(async (prismaClient) => {
            // Verify customer has good credit
            const loan = await prismaClient.loan.findUnique({
                where: { loan_id: loanId },
                include: { customer: true }
            });
            if (!loan) {
                throw new Error('Loan not found');
            }
            if (loan.status !== 'PENDING') {
                throw new Error('Loan is not in pending state');
            }
            if (loan.customer.kyc_status !== 'VERIFIED') {
                throw new Error('Customer KYC not verified');
            }
            // Check no pending/default loans
            const pendingLoans = await prismaClient.loan.count({
                where: {
                    customer_id: loan.customer_id,
                    status: { in: ['PENDING', 'DEFAULT'] }
                }
            });
            if (pendingLoans > 1) { // >1 because current loan is pending
                throw new Error('Customer has pending or defaulted loans');
            }
            // Update loan status to APPROVED
            const updatedLoan = await prismaClient.loan.update({
                where: { loan_id: loanId },
                data: {
                    status: 'APPROVED',
                    approved_by: req.user?.id,
                    disbursement_date: disbursementDate ? new Date(disbursementDate) : new Date(),
                    maturity_date: maturityDate ? new Date(maturityDate) : undefined
                },
                include: {
                    customer: { select: { first_name: true, last_name: true } },
                    approvedBy: { select: { first_name: true, last_name: true } }
                }
            });
            // Create audit log
            if (req.user?.id) {
                await prismaClient.auditLog.create({
                    data: {
                        employee_id: req.user.id,
                        entity_type: 'LOAN',
                        entity_id: loanId,
                        action: 'APPROVE',
                        new_value: JSON.stringify({ status: 'APPROVED' })
                    }
                });
            }
            return updatedLoan;
        }, {
            isolationLevel: 'Serializable'
        });
        res.json({
            message: 'Loan approved successfully',
            loan: result
        });
    }
    catch (error) {
        next(error);
    }
});
// Get loan statistics
router.get('/stats', auth_1.authenticate, (0, auth_1.authorize)(['LOAN_OFFICER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const { branchId } = req.query;
        const where = {};
        if (branchId)
            where.branch_id = Number(branchId);
        const stats = await prisma.$queryRaw `
      SELECT status, COUNT(*) as count, SUM(principal_amount) as total_amount
      FROM loan
      ${where.branch_id ? `WHERE branch_id = ${where.branch_id}` : ''}
      GROUP BY status
    `;
        res.json(stats);
    }
    catch (error) {
        next(error);
    }
});
exports.default = router;
