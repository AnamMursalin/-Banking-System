# Distributed Online Banking System Setup Plan
*Aligned with Assignment 1 & 2, uses exact tables/attributes from provided Mermaid ERD*
*Updated to include Express.js as the backend framework per user request*

## Prerequisites
- Node.js v18+, Docker + Docker Compose, Git
- Frontend: Initialize Next.js + TypeScript: `npx create-next-app@latest frontend --typescript`
- Backend: Create Express.js + TypeScript project in `/backend`:
  ```bash
  mkdir backend && cd backend && npm init -y
  npm install express cors helmet jsonwebtoken bcrypt dotenv ioredis @prisma/client
  npm install -D typescript ts-node @types/express @types/cors @types/node @types/jsonwebtoken @types/bcrypt jest ts-jest @types/jest
  ```
- Install shared tooling: Prisma CLI (`npm install -g prisma`)
- PostgreSQL configured to use `DECIMAL` for all financial fields

## Phase1: Database Schema Creation
Strict creation order based on Mermaid ERD FK dependencies:

| Order | Table | Dependencies | Exact Attributes (from Mermaid) |
|-------|-------|--------------|-----------------------------------|
| 1 | BANK | None | bank_id (PK), bank_name, swift_code, country, headquarters, created_at |
| 2 | RAAST_NETWORK | None | raast_id (PK), network_name, api_endpoint, auth_token_hash, is_active |
| 3 | CUSTOMER | None | customer_id (PK), first_name, last_name, cnic, email, phone, address, dob, kyc_status, created_at |
| 4 | BRANCH | BANK | branch_id (PK), bank_id (FK→BANK), branch_name, address, city, phone, is_active |
| 5 | EMPLOYEE | BRANCH | employee_id (PK), branch_id (FK→BRANCH), first_name, last_name, role, email, hire_date, is_active |
| 6 | ACCOUNT | CUSTOMER, BRANCH | account_id (PK), customer_id (FK→CUSTOMER), branch_id (FK→BRANCH), account_number, account_type, balance (DECIMAL), currency, status, opened_at |
| 7 | CARD | ACCOUNT | card_id (PK), account_id (FK→ACCOUNT), card_number, card_type, expiry_date, cvv_hash, daily_limit (DECIMAL), status |
| 8 | LOAN | CUSTOMER, BRANCH, EMPLOYEE | loan_id (PK), customer_id (FK→CUSTOMER), branch_id (FK→BRANCH), approved_by (FK→EMPLOYEE), principal_amount (DECIMAL), interest_rate (DECIMAL), tenure_months, loan_type, status, disbursement_date, maturity_date |
| 9 | TRANSACTION | ACCOUNT (from/to) | transaction_id (PK), from_account_id (FK→ACCOUNT), to_account_id (FK→ACCOUNT), amount (DECIMAL), currency, type, status, description, created_at |
| 10 | INTERBANK_TRANSFER | TRANSACTION, RAAST_NETWORK | transfer_id (PK), transaction_id (FK→TRANSACTION), raast_network_id (FK→RAAST_NETWORK), sender_bank_swift, receiver_bank_swift, raast_reference, settlement_status, initiated_at, settled_at |
| 11 | LOAN_REPAYMENT | LOAN, TRANSACTION | repayment_id (PK), loan_id (FK→LOAN), transaction_id (FK→TRANSACTION), amount_paid (DECIMAL), principal_component (DECIMAL), interest_component (DECIMAL), remaining_balance (DECIMAL), due_date, paid_date, status |
| 12 | AUDIT_LOG | EMPLOYEE | log_id (PK), employee_id (FK→EMPLOYEE), entity_type, entity_id, action, old_value, new_value, logged_at, ip_address |

### Indexes (Assign 2 §6.1)
| Table | Indexed Fields | Reason |
|-------|----------------|--------|
| CUSTOMER | cnic, email | Unique lookups, KYC checks |
| ACCOUNT | customer_id, branch_id, account_number | Join performance, search |
| TRANSACTION | from_account_id, to_account_id, created_at | Date range, account queries |
| LOAN | customer_id, branch_id, status | Approval workflow, loan search |
| LOAN_REPAYMENT | loan_id, due_date | Overdue queries, payment tracking |
| AUDIT_LOG | employee_id, entity_type, entity_id | Audit searches |
| CARD | account_id, status | Card lookup by account |

*Deliverable: Initialized PostgreSQL database with all 12 tables, exact attributes, and indexes*

### Prisma Setup (after Phase1)
- Create `backend/prisma/schema.prisma` (✅ created - maps all Mermaid ERD tables)
- Run `npx prisma migrate dev --name init` to create initial migration from `db-schema.sql`
- Run `npx prisma generate` to generate Prisma Client
- Environment config: Copy `backend/.env.example` to `backend/.env` and update values

*Deliverable: Prisma ORM configured with migrations and type-safe client*

## Phase1.5: Docker Configuration
Containerize all services using Docker and Docker Compose for consistent deployment:

### Backend Dockerfile (`/backend/Dockerfile`)
- Multi-stage build: `node:18-alpine` base → install deps → copy source → compile TypeScript → production stage
- Copy `package*.json`, run `npm ci --only=production`, copy compiled JS from `dist/`
- Expose port 3001, start with `node dist/server.js`

### Frontend Dockerfile (`/frontend/Dockerfile`)
- Multi-stage build: `node:18-alpine` for build → `nginx:alpine` for serving
- Build Next.js with `npm run build`, configure `NEXT_PUBLIC_API_URL` to point to backend container
- Copy static output to nginx html directory with proper config

### docker-compose.yml
Services:
1. **postgres**: Official `postgres:15-alpine` image, persist data via volume, env vars for POSTGRES_USER/PASSWORD/DB
2. **redis**: Official `redis:7-alpine` image, persist data via volume, enable AOF persistence
3. **backend**: Build from `/backend/Dockerfile`, depends on postgres/redis, env vars for DATABASE_URL, REDIS_URL, JWT_SECRET
4. **frontend**: Build from `/frontend/Dockerfile`, depends on backend, map port 3000

### Useful Commands
- `docker compose up -d` → Start all services in detached mode
- `docker compose down -v` → Stop services and remove volumes
- `docker compose logs -f backend` → View backend logs
- `docker compose exec postgres psql -U user -d banking` → Access PostgreSQL CLI

*Deliverable: Dockerized services running via docker-compose*

## Phase2: Express.js Backend Services (Assign 1 §5, Assign 2 §7.3)
Implement Express.js REST API with TypeScript in `/backend/src`:
- Configure `tsconfig.json` for TypeScript, set up `ts-node-dev` for hot-reload development
- Create Express app (`app.ts`) with middleware: CORS, Helmet (security headers), JSON parser, URL encoder, cookie parser
- Initialize Prisma client for PostgreSQL connection, Redis client (ioredis) for caching/distributed locking
- Health Routes (`/api/health`, `/api/ready`): ✅ Created in `src/routes/health.ts` - Docker healthcheck endpoints
- Auth Routes (`/api/auth`): JWT + MFA, RBAC middleware (roles: Customer, Teller, Loan Officer, Branch Manager, Admin, Auditor per Assign 2 §8.1)
- Account Routes (`/api/accounts`): CRUD, balance queries, KYC status checks
- Transaction Routes (`/api/transactions`): Deposits, withdrawals, internal transfers with row-level locking
- Loan Routes (`/api/loans`): Credit scoring, repayment schedules, approval workflows
- Interbank Routes (`/api/interbank`): Raast integration via RAAST_NETWORK table (sender/receiver SWIFT, settlement status)
- 2PC Coordinator: ✅ Created in `src/services/transactionCoordinator.ts` - Two-Phase Commit state machine
- Audit Middleware: Auto-log all sensitive operations to AUDIT_LOG table
- Global error handling middleware, Joi/Zod request validation
- Environment config: ✅ Created `.env.example` with all required variables
- Express app listens on port 3001 (configurable via `.env`)
- Server startup: ✅ Created `start.sh` script

*Deliverable: Type-safe Express.js REST API with unit tests*

### Progress Update (Build Mode - Final Session)
✅ **Completed:**
1. Prerequisites verified ✅ (Node v24, npm 11, Docker 29, Docker Compose 5)
2. Docker services started ✅ (postgres:15-alpine + redis:7-alpine - both healthy)
3. Prisma schema created ✅ (`backend/prisma/schema.prisma`)
4. Prisma Client generated ✅ (v6.19.3)
5. TypeScript compilation successful ✅ (`npm run build`)
6. **Express.js backend FULLY IMPLEMENTED ✅:**
   - `app.ts` - Express app with CORS, Helmet, JSON parsing ✅
   - `server.ts` - Server entry point ✅
   - `routes/health.ts` - Health check endpoints ✅
   - `routes/auth.ts` - JWT + MFA authentication ✅
   - `routes/accounts.ts` - Account CRUD with RBAC ✅
   - `routes/transactions.ts` - All 5 core transactions ✅
   - `routes/loans.ts` - Loan management (apply/approve/repay) ✅
   - `middleware/auth.ts` - Authentication + authorization ✅
   - `services/transactionCoordinator.ts` - 2PC implementation ✅
7. Environment config ✅ (`.env.example` + `.env`)
8. Server startup scripts ✅ (`start.sh`, `test-api.sh`)
9. API endpoints tested ✅ (root, health, auth middleware working)
10. **Next.js frontend created ✅:**
    - `/frontend` initialized with TypeScript + Tailwind ✅
    - `src/app/page.tsx` - Role-based dashboard views ✅
    - `.env.local` configured for API URL ✅
    - `Dockerfile` created for containerization ✅
11. **Docker configuration complete ✅:**
    - `docker-compose.yml` includes all 4 services ✅
    - Healthchecks configured for postgres + redis ✅
    - All Dockerfiles created (backend, frontend) ✅

🔄 **In Progress:**
- Full stack testing (frontend ↔ backend ↔ database)
- Phase6: Testing & Benchmarking

📋 **Next Steps:**
1. Run `docker compose up -d` to start full stack
2. Test frontend login flow with backend
3. Phase6: Unit/Integration/Concurrency/Distributed tests
4. Phase7: Finalization (report, benchmarks, deployment)

## Phase3: Core Transactions (Assign 2 §5)
Implement 5 mandatory transactions using Mermaid attributes:
1. Account Balance Transfer: Update ACCOUNT.balance, insert TRANSACTION record
2. Loan Repayment: Insert LOAN_REPAYMENT with principal/interest split, update LOAN.principal_amount
3. Customer Account Search: JOIN CUSTOMER, ACCOUNT, BRANCH
4. Monthly Transaction Reporting: Aggregate TRANSACTION.amount by month/type
5. Concurrent Loan Approval: SERIALIZABLE isolation, insert AUDIT_LOG

*Deliverable: Verified transaction logic with row-level locking*

## Phase4: Distributed Systems & 2PC (Assign 1 CCP, Assign 2 §7.4)
1. Sharded PostgreSQL clusters: Shard key = `bank_id`
2. Two-Phase Commit Protocol: Transaction Coordinator, crash recovery, Redis distributed locking
3. Raast Integration: Use RAAST_NETWORK.api_endpoint and auth_token_hash

### 2PC State Machine Diagram
```
[INIT] → PREPARE_SENT → PREPARED → COMMIT_SENT → COMMITTED
   ↓           ↓              ↓              ↓
   └────→ ROLLBACK_SENT → ROLLED_BACK
               ↓
            FAILED (timeout/recovery)
```

### Implementation Files (✅ created)
- `backend/src/services/transactionCoordinator.ts`: Full 2PC coordinator with:
  - State machine: INIT → PREPARE → COMMIT → ROLLBACK
  - Distributed locking via Redis (`lock:account:{id}`)
  - Timeout handling and crash recovery (`recoverTimedOutTransactions()`)
  - Participant management for cross-shard transactions

*Deliverable: Distributed transaction support with 2PC*

## Phase5: Frontend & Security (Assign 2 §8)
- Next.js React frontend (in `/frontend`) with RBAC-restricted views per role
- Frontend connects to Express.js backend at `http://localhost:3001`
- Security: Encrypted columns (cvv_hash, auth_token_hash, cnic), TLS, immutable AUDIT_LOG

*Deliverable: Responsive, secure frontend with Express.js backend integration*

## Phase6: Testing & Benchmarking (Assign 1 §8, Assign 2 §9.3)
1. Unit Tests: Jest (TypeScript for Express.js backend), pgTAP (PostgreSQL)
2. Integration Tests: Multi-table transactions, API endpoint tests
3. Concurrency Tests: Parallel transactions, deadlock detection
4. Distributed Tests: 2PC failure scenarios
5. Performance Tests: pgbench (DB), autocannon (Express.js API)

*Deliverable: Test suite, benchmark report*

## Phase7: Finalization
- Validate immutable AUDIT_LOG for all operations
- Compile technical report: Design decisions, CCP alignment, performance analysis
- Dockerized proof-of-concept deployment: `docker compose up -d`
- Verify all containers running: `docker compose ps`
- Test full stack: Frontend (localhost:3000) → Backend API (localhost:3001) → PostgreSQL + Redis

*Deliverable: Full system, report, test results, Dockerized deployment*
