# Distrbuted Online Banking System

An Online Banking System with distributed transaction support using Two-Phase Commit (2PC) protocol, built with Next.js (Frontend) and Express.js (Backend).

## Features

- **Authentication**: JWT + MFA with role-based access (Customer, Teller, Loan Officer, Branch Manager, Admin, Auditor)
- **Account Management**: CRUD operations with KYC validation
- **Transactions**: Transfers, deposits, withdrawals with 2PC for distributed consistency
- **Loan Management**: Applications, approvals, repayments with interest calculations
- **Audit Trail**: Immutable audit logs for regulatory compliance
- **Distributed Systems**: Two-Phase Commit protocol with Redis distributed locking
- **Containerized**: Full Docker + Docker Compose setup

## Tech Stack

| Component | Technology |
|------------|-------------|
| Frontend | Next.js 15, TypeScript, Tailwind CSS |
| Backend | Express.js, TypeScript, Prisma ORM |
| Database | PostgreSQL 15 |
| Cache/Lock | Redis 7 |
| Container | Docker, Docker Compose |



## Quick Start

### Prerequisites
- Node.js >= 18
- Docker + Docker Compose
- Git

### Option 1: Docker (Recommended)
```bash
# Clone and start all services
docker compose up -d

# Services:
# - Frontend: http://localhost:3000
# - Backend API: http://localhost:3001
# - PostgreSQL: localhost:5432
# - Redis: localhost:6379

# View logs
docker compose logs -f

# Stop services
docker compose down
```

### Option 2: Local Development
```bash
# 1. Start infrastructure
docker compose up -d postgres redis

# 2. Setup backend
cd backend
npm install
cp .env.example .env
npx prisma generate
npm run build
npm run dev

# 3. Setup frontend (new terminal)
cd frontend
npm install
npm run dev
```

## API Endpoints

### Authentication
- `POST /api/auth/login` - Login with email, password, role
- `POST /api/auth/verify-mfa` - Verify MFA code
- `POST /api/auth/logout` - Logout

### Accounts
- `GET /api/accounts` - List accounts (filtered by customer/branch)
- `GET /api/accounts/:id` - Get account details
- `GET /api/accounts/:id/balance` - Get account balance
- `POST /api/accounts` - Create new account
- `PATCH /api/accounts/:id/status` - Update account status

### Transactions
- `POST /api/transactions/transfer` - Transfer money (uses 2PC)
- `POST /api/transactions/loan-repayment` - Loan repayment
- `GET /api/transactions/search` - Search customer accounts
- `GET /api/transactions/report/monthly` - Monthly transaction report
- `POST /api/transactions/loan-approval` - Approve loan (SERIALIZABLE)
- `GET /api/transactions/history` - Transaction history

### Loans
- `GET /api/loans` - List loans (filtered by customer/branch/status)
- `GET /api/loans/:id` - Get loan details
- `GET /api/loans/:id/repayments` - Get loan repayments
- `POST /api/loans/apply` - Apply for loan
- `POST /api/loans/:id/approve` - Approve loan
- `GET /api/loans/stats` - Loan statistics

### Health
- `GET /api/health` - Health check (API + Database + Redis)
- `GET /api/ready` - Readiness check

## Environment Variables

### Backend (.env)
```
NODE_ENV=development
PORT=3001
DATABASE_URL="postgresql://banking_user:banking_pass@localhost:5432/banking_db"
REDIS_URL=redis://localhost:6379
JWT_SECRET=your-super-secret-jwt-key
JWT_EXPIRES_IN=1d
ALLOWED_ORIGINS=http://localhost:3000
```

### Frontend (.env.local)
```
NEXT_PUBLIC_API_URL=http://localhost:3001
```

## Database Schema

12 normalized tables (3NF) with indexes:
- BANK, BRANCH, CUSTOMER, EMPLOYEE
- ACCOUNT, CARD, TRANSACTION
- LOAN, LOAN_REPAYMENT
- INTERBANK_TRANSFER, RAAST_NETWORK
- AUDIT_LOG

See `backend/prisma/schema.prisma` for full schema.

## Testing

```bash
# Backend unit tests
cd backend && npm test

# API integration tests (requires running server)
cd backend && npm run test:integration

# Database benchmarks
pgbench -h localhost -p 5432 -U banking_user banking_db

# API benchmarks
autocannon -c 100 -d 10 http://localhost:3001/api/health
```

## License

MIT License


