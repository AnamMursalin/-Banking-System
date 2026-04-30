"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const client_1 = require("@prisma/client");
const auth_1 = require("../middleware/auth");
const transactionCoordinator_1 = require("../services/transactionCoordinator");
const router = (0, express_1.Router)();
const prisma = new client_1.PrismaClient();
// Query 1: Account Balance Transfer (Two-Phase Commit)
router.post('/transfer', auth_1.authenticate, (0, auth_1.authorize)(['CUSTOMER', 'TELLER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const { fromAccountId, toAccountId, amount, description } = req.body;
        if (!fromAccountId || !toAccountId || !amount || amount <= 0) {
            return res.status(400).json({ error: 'Invalid transfer parameters' });
        }
        // Use 2PC for distributed transactions
        const result = await transactionCoordinator_1.coordinator.initiateTransaction([
            { id: `acc_${fromAccountId}`, accountId: fromAccountId, shardKey: `account:${fromAccountId}` },
            { id: `acc_${toAccountId}`, accountId: toAccountId, shardKey: `account:${toAccountId}` }
        ], [
            { accountId: fromAccountId, amount: Number(amount), type: 'DEBIT' },
            { accountId: toAccountId, amount: Number(amount), type: 'CREDIT' }
        ]);
        if (!result.success) {
            return res.status(400).json({ error: result.error || 'Transfer failed' });
        }
        // Create transaction record
        const transaction = await prisma.transaction.create({
            data: {
                from_account_id: fromAccountId,
                to_account_id: toAccountId,
                amount: new client_1.Prisma.Decimal(amount),
                type: 'TRANSFER',
                status: 'COMPLETED',
                description
            }
        });
        res.status(201).json({
            message: 'Transfer completed successfully',
            transactionId: transaction.transaction_id,
            distributedTxId: result.transactionId
        });
    }
    catch (error) {
        next(error);
    }
});
// Query 2: Loan Repayment Processing
router.post('/loan-repayment', auth_1.authenticate, (0, auth_1.authorize)(['CUSTOMER', 'TELLER', 'BRANCH_MANAGER']), async (req, res, next) => {
    try {
        const { loanId, amountPaid } = req.body;
        if (!loanId || !amountPaid || amountPaid <= 0) {
            return res.status(400).json({ error: 'Invalid repayment parameters' });
        }
        // Get loan details
        const loan = await prisma.loan.findUnique({
            where: { loan_id: loanId },
            include: { repayments: { orderBy: { due_date: 'desc' }, take: 1 } }
        });
        if (!loan) {
            return res.status(404).json({ error: 'Loan not found' });
        }
        // Calculate interest and principal components (simplified)
        const interestComponent = loan.principal_amount.mul(loan.interest_rate).div(100).div(12);
        const principalComponent = new client_1.Prisma.Decimal(amountPaid).sub(interestComponent);
        const remainingBalance = loan.principal_amount.sub(principalComponent);
        // Create transaction record
        const transaction = await prisma.transaction.create({
            data: {
                amount: new client_1.Prisma.Decimal(amountPaid),
                type: 'LOAN_REPAYMENT',
                status: 'COMPLETED'
            }
        });
        // Create loan repayment record
        const repayment = await prisma.loanRepayment.create({
            data: {
                loan_id: loanId,
                transaction_id: transaction.transaction_id,
                amount_paid: new client_1.Prisma.Decimal(amountPaid),
                principal_component: principalComponent,
                interest_component: interestComponent,
                remaining_balance: remainingBalance,
                due_date: new Date(), // Simplified - should be next due date
                paid_date: new Date(),
                status: 'PAID'
            }
        });
        // Update loan remaining balance
        await prisma.loan.update({
            where: { loan_id: loanId },
            data: { principal_amount: remainingBalance }
        });
        res.status(201).json({
            message: 'Loan repayment recorded successfully',
            repaymentId: repayment.repayment_id,
            remainingBalance
        });
    }
    catch (error) {
        next(error);
    }
});
// Query 3: Customer Account Search with Join
router.get('/search', auth_1.authenticate, (0, auth_1.authorize)(['TELLER', 'BRANCH_MANAGER', 'ADMIN', 'AUDITOR']), async (req, res, next) => {
    try {
        const { email, cnic, accountNumber } = req.query;
        if (!email && !cnic && !accountNumber) {
            return res.status(400).json({ error: 'Provide at least one search parameter (email, cnic, or accountNumber)' });
        }
        const customers = await prisma.customer.findMany({
            where: {
                OR: [
                    email ? { email: { contains: email } } : undefined,
                    cnic ? { cnic: cnic } : undefined,
                    accountNumber
                        ? {
                            accounts: {
                                some: { account_number: accountNumber }
                            }
                        }
                        : undefined
                ].filter(Boolean)
            },
            include: {
                accounts: {
                    include: {
                        branch: { select: { branch_name: true, city: true } }
                    }
                }
            }
        });
        // Format response
        const results = customers.flatMap(customer => customer.accounts.map(account => ({
            customerName: `${customer.first_name} ${customer.last_name}`,
            email: customer.email,
            kycStatus: customer.kyc_status,
            accountNumber: account.account_number,
            accountType: account.account_type,
            balance: account.balance,
            status: account.status,
            branch: account.branch.branch_name,
            city: account.branch.city
        })));
        res.json(results);
    }
    catch (error) {
        next(error);
    }
});
// Query 4: Monthly Transaction Reporting
router.get('/report/monthly', auth_1.authenticate, (0, auth_1.authorize)(['TELLER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const { year = new Date().getFullYear() } = req.query;
        const transactions = await prisma.$queryRaw `
      SELECT 
        DATE_TRUNC('month', created_at) AS month,
        type,
        COUNT(*) AS total_transactions,
        SUM(amount) AS total_amount,
        AVG(amount) AS avg_amount,
        MIN(amount) AS min_amount,
        MAX(amount) AS max_amount
      FROM "transaction"
      WHERE EXTRACT(YEAR FROM created_at) = ${Number(year)}
      GROUP BY DATE_TRUNC('month', created_at), type
      ORDER BY month, type
    `;
        res.json(transactions);
    }
    catch (error) {
        next(error);
    }
});
// Query 5: Concurrent Loan Approval Transaction
router.post('/loan-approval', auth_1.authenticate, (0, auth_1.authorize)(['LOAN_OFFICER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const { customerId, branchId, loanId } = req.body;
        if (!customerId || !loanId) {
            return res.status(400).json({ error: 'Customer ID and Loan ID required' });
        }
        // Use SERIALIZABLE isolation for concurrent loan approval
        const result = await prisma.$transaction(async (prismaClient) => {
            // Verify customer has good credit (kyc_status = 'VERIFIED')
            const customer = await prismaClient.customer.findUnique({
                where: { customer_id: customerId }
            });
            if (!customer || customer.kyc_status !== 'VERIFIED') {
                throw new Error('Customer KYC not verified');
            }
            // Check no pending/default loans
            const pendingLoans = await prismaClient.loan.count({
                where: {
                    customer_id: customerId,
                    status: { in: ['PENDING', 'DEFAULT'] }
                }
            });
            if (pendingLoans > 0) {
                throw new Error('Customer has pending or defaulted loans');
            }
            // Update loan status to APPROVED
            const loan = await prismaClient.loan.update({
                where: { loan_id: loanId },
                data: {
                    status: 'APPROVED',
                    approved_by: req.user?.id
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
            return loan;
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
// Get transaction history
router.get('/history', auth_1.authenticate, (0, auth_1.authorize)(['CUSTOMER', 'TELLER', 'BRANCH_MANAGER', 'ADMIN']), async (req, res, next) => {
    try {
        const { accountId, limit = '50', offset = '0' } = req.query;
        const where = {};
        if (accountId) {
            where.OR = [
                { from_account_id: Number(accountId) },
                { to_account_id: Number(accountId) }
            ];
        }
        // Customers can only view their own account transactions
        if (req.user?.role === 'CUSTOMER') {
            const customerAccounts = await prisma.account.findMany({
                where: { customer_id: req.user.id },
                select: { account_id: true }
            });
            const accountIds = customerAccounts.map(a => a.account_id);
            where.OR = accountIds.map(id => [
                { from_account_id: id },
                { to_account_id: id }
            ]).flat();
        }
        const transactions = await prisma.transaction.findMany({
            where,
            orderBy: { created_at: 'desc' },
            take: Number(limit),
            skip: Number(offset),
            include: {
                fromAccount: { select: { account_number: true } },
                toAccount: { select: { account_number: true } }
            }
        });
        res.json(transactions);
    }
    catch (error) {
        next(error);
    }
});
exports.default = router;
