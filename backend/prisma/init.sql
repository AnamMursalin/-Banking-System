CREATE TABLE BANK (
    bank_id SERIAL PRIMARY KEY,
    bank_name VARCHAR(255) NOT NULL,
    swift_code VARCHAR(11) NOT NULL UNIQUE,
    country VARCHAR(100) NOT NULL,
    headquarters VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE RAAST_NETWORK (
    raast_id SERIAL PRIMARY KEY,
    network_name VARCHAR(255) NOT NULL,
    api_endpoint VARCHAR(255) NOT NULL,
    auth_token_hash VARCHAR(255) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE CUSTOMER (
    customer_id SERIAL PRIMARY KEY,
    first_name VARCHAR(255) NOT NULL,
    last_name VARCHAR(255) NOT NULL,
    cnic VARCHAR(15) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(20),
    address TEXT,
    dob DATE,
    kyc_status VARCHAR(50) DEFAULT 'PENDING',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE BRANCH (
    branch_id SERIAL PRIMARY KEY,
    bank_id INTEGER NOT NULL REFERENCES BANK(bank_id),
    branch_name VARCHAR(255) NOT NULL,
    address TEXT NOT NULL,
    city VARCHAR(100) NOT NULL,
    phone VARCHAR(20),
    is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE EMPLOYEE (
    employee_id SERIAL PRIMARY KEY,
    branch_id INTEGER NOT NULL REFERENCES BRANCH(branch_id),
    first_name VARCHAR(255) NOT NULL,
    last_name VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    hire_date DATE NOT NULL,
    is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE ACCOUNT (
    account_id SERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES CUSTOMER(customer_id),
    branch_id INTEGER NOT NULL REFERENCES BRANCH(branch_id),
    account_number VARCHAR(50) NOT NULL UNIQUE,
    account_type VARCHAR(50) NOT NULL,
    balance DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    currency VARCHAR(3) DEFAULT 'PKR',
    status VARCHAR(50) DEFAULT 'ACTIVE',
    opened_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE CARD (
    card_id SERIAL PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES ACCOUNT(account_id),
    card_number VARCHAR(16) NOT NULL UNIQUE,
    card_type VARCHAR(50) NOT NULL,
    expiry_date DATE NOT NULL,
    cvv_hash VARCHAR(255) NOT NULL,
    daily_limit DECIMAL(10,2) DEFAULT 50000.00,
    status VARCHAR(50) DEFAULT 'ACTIVE'
);

CREATE TABLE LOAN (
    loan_id SERIAL PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES CUSTOMER(customer_id),
    branch_id INTEGER NOT NULL REFERENCES BRANCH(branch_id),
    approved_by INTEGER REFERENCES EMPLOYEE(employee_id),
    principal_amount DECIMAL(15,2) NOT NULL,
    interest_rate DECIMAL(5,2) NOT NULL,
    tenure_months INTEGER NOT NULL,
    loan_type VARCHAR(50) NOT NULL,
    status VARCHAR(50) DEFAULT 'PENDING',
    disbursement_date DATE,
    maturity_date DATE
);

CREATE TABLE TRANSACTION (
    transaction_id SERIAL PRIMARY KEY,
    from_account_id INTEGER REFERENCES ACCOUNT(account_id),
    to_account_id INTEGER REFERENCES ACCOUNT(account_id),
    amount DECIMAL(15,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'PKR',
    type VARCHAR(50) NOT NULL,
    status VARCHAR(50) DEFAULT 'COMPLETED',
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE INTERBANK_TRANSFER (
    transfer_id SERIAL PRIMARY KEY,
    transaction_id INTEGER NOT NULL REFERENCES TRANSACTION(transaction_id),
    raast_network_id INTEGER NOT NULL REFERENCES RAAST_NETWORK(raast_id),
    sender_bank_swift VARCHAR(11) NOT NULL,
    receiver_bank_swift VARCHAR(11) NOT NULL,
    raast_reference VARCHAR(255) UNIQUE,
    settlement_status VARCHAR(50) DEFAULT 'PENDING',
    initiated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    settled_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE LOAN_REPAYMENT (
    repayment_id SERIAL PRIMARY KEY,
    loan_id INTEGER NOT NULL REFERENCES LOAN(loan_id),
    transaction_id INTEGER REFERENCES TRANSACTION(transaction_id),
    amount_paid DECIMAL(15,2) NOT NULL,
    principal_component DECIMAL(15,2) NOT NULL,
    interest_component DECIMAL(15,2) NOT NULL,
    remaining_balance DECIMAL(15,2) NOT NULL,
    due_date DATE NOT NULL,
    paid_date DATE,
    status VARCHAR(50) DEFAULT 'PENDING'
);

CREATE TABLE AUDIT_LOG (
    log_id SERIAL PRIMARY KEY,
    employee_id INTEGER REFERENCES EMPLOYEE(employee_id),
    entity_type VARCHAR(50) NOT NULL,
    entity_id INTEGER NOT NULL,
    action VARCHAR(50) NOT NULL,
    old_value TEXT,
    new_value TEXT,
    logged_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    ip_address VARCHAR(45)
);

CREATE INDEX idx_customer_cnic ON CUSTOMER(cnic);
CREATE INDEX idx_customer_email ON CUSTOMER(email);
CREATE INDEX idx_account_customer_id ON ACCOUNT(customer_id);
CREATE INDEX idx_account_branch_id ON ACCOUNT(branch_id);
CREATE INDEX idx_account_account_number ON ACCOUNT(account_number);
CREATE INDEX idx_transaction_from_account_id ON TRANSACTION(from_account_id);
CREATE INDEX idx_transaction_to_account_id ON TRANSACTION(to_account_id);
CREATE INDEX idx_transaction_created_at ON TRANSACTION(created_at);
CREATE INDEX idx_loan_customer_id ON LOAN(customer_id);
CREATE INDEX idx_loan_branch_id ON LOAN(branch_id);
CREATE INDEX idx_loan_status ON LOAN(status);
CREATE INDEX idx_loan_repayment_loan_id ON LOAN_REPAYMENT(loan_id);
CREATE INDEX idx_loan_repayment_due_date ON LOAN_REPAYMENT(due_date);
CREATE INDEX idx_audit_log_employee_id ON AUDIT_LOG(employee_id);
CREATE INDEX idx_audit_log_entity_type_id ON AUDIT_LOG(entity_type, entity_id);
CREATE INDEX idx_card_account_id ON CARD(account_id);
CREATE INDEX idx_card_status ON CARD(status);
