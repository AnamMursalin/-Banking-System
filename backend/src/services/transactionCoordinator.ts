import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

export enum TwoPCState {
  INIT = 'INIT',
  PREPARE_SENT = 'PREPARE_SENT',
  PREPARED = 'PREPARED',
  COMMIT_SENT = 'COMMIT_SENT',
  COMMITTED = 'COMMITTED',
  ROLLBACK_SENT = 'ROLLBACK_SENT',
  ROLLED_BACK = 'ROLLED_BACK',
  FAILED = 'FAILED'
}

interface TransactionParticipant {
  id: string;
  accountId: number;
  shardKey: string; // e.g., 'bank_id:1'
  prepareUrl?: string;
  commitUrl?: string;
  rollbackUrl?: string;
}

interface DistributedTransaction {
  transactionId: string;
  state: TwoPCState;
  participants: TransactionParticipant[];
  createdAt: Date;
  timeoutMs: number;
}

export class TwoPhaseCommitCoordinator {
  private readonly TRANSACTION_PREFIX = '2pc:tx:';
  private readonly TIMEOUT_MS = 30000; // 30 seconds

  async initiateTransaction(
    participants: TransactionParticipant[],
    operations: Array<{ accountId: number; amount: number; type: 'DEBIT' | 'CREDIT' }>
  ): Promise<{ success: boolean; transactionId?: string; error?: string }> {
    const transactionId = `tx_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const distributedTx: DistributedTransaction = {
      transactionId,
      state: TwoPCState.INIT,
      participants,
      createdAt: new Date(),
      timeoutMs: this.TIMEOUT_MS
    };

    try {
      // Store transaction state in Redis
      await redis.setex(
        `${this.TRANSACTION_PREFIX}${transactionId}`,
        this.TIMEOUT_MS / 1000,
        JSON.stringify(distributedTx)
      );

      // Phase 1: Prepare
      const prepareResult = await this.preparePhase(transactionId, operations);
      if (!prepareResult.success) {
        await this.rollbackPhase(transactionId);
        return { success: false, transactionId, error: prepareResult.error };
      }

      // Phase 2: Commit
      const commitResult = await this.commitPhase(transactionId);
      if (!commitResult.success) {
        await this.rollbackPhase(transactionId);
        return { success: false, transactionId, error: commitResult.error };
      }

      return { success: true, transactionId };
    } catch (error) {
      await this.rollbackPhase(transactionId);
      return { success: false, transactionId, error: (error as Error).message };
    }
  }

  private async preparePhase(
    transactionId: string,
    operations: Array<{ accountId: number; amount: number; type: 'DEBIT' | 'CREDIT' }>
  ): Promise<{ success: boolean; error?: string }> {
    try {
      // Update state
      await this.updateTransactionState(transactionId, TwoPCState.PREPARE_SENT);

      // Acquire distributed locks on all accounts using Redis
      const lockPromises = operations.map(op => 
        this.acquireLock(`account:${op.accountId}`, transactionId)
      );
      
      const lockResults = await Promise.all(lockPromises);
      if (lockResults.some(result => !result)) {
        return { success: false, error: 'Failed to acquire locks on all accounts' };
      }

      // Begin database transaction and check balances
      const participantChecks = await Promise.all(
        operations.map(async (op) => {
          if (op.type === 'DEBIT') {
            const account = await prisma.account.findUnique({
              where: { account_id: op.accountId }
            });
            if (!account || account.balance.toNumber() < op.amount) {
              return false;
            }
          }
          return true;
        })
      );

      if (participantChecks.some(check => !check)) {
        await Promise.all(operations.map(op => this.releaseLock(`account:${op.accountId}`, transactionId)));
        return { success: false, error: 'Insufficient funds or account not found' };
      }

      await this.updateTransactionState(transactionId, TwoPCState.PREPARED);
      return { success: true };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  private async commitPhase(transactionId: string): Promise<{ success: boolean; error?: string }> {
    try {
      await this.updateTransactionState(transactionId, TwoPCState.COMMIT_SENT);

      // Execute actual database operations
      const txData = await this.getTransaction(transactionId);
      if (!txData) throw new Error('Transaction not found');

      // Perform the transaction using Prisma transaction
      await prisma.$transaction(async (prismaClient) => {
        // Apply all operations (simplified - in real scenario, parse from stored data)
        // This is where you'd apply the actual balance updates
      });

      await this.updateTransactionState(transactionId, TwoPCState.COMMITTED);

      // Release locks
      const tx = JSON.parse(txData) as DistributedTransaction;
      await Promise.all(
        tx.participants.map(p => this.releaseLock(`account:${p.accountId}`, transactionId))
      );

      // Clean up
      await redis.del(`${this.TRANSACTION_PREFIX}${transactionId}`);

      return { success: true };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  private async rollbackPhase(transactionId: string): Promise<void> {
    try {
      await this.updateTransactionState(transactionId, TwoPCState.ROLLBACK_SENT);

      const txData = await this.getTransaction(transactionId);
      if (txData) {
        const tx = JSON.parse(txData) as DistributedTransaction;
        await Promise.all(
          tx.participants.map(p => this.releaseLock(`account:${p.accountId}`, transactionId))
        );
      }

      await this.updateTransactionState(transactionId, TwoPCState.ROLLED_BACK);
      await redis.del(`${this.TRANSACTION_PREFIX}${transactionId}`);
    } catch (error) {
      console.error('Rollback failed:', error);
      await this.updateTransactionState(transactionId, TwoPCState.FAILED);
    }
  }

  private async acquireLock(resource: string, transactionId: string): Promise<boolean> {
    const lockKey = `lock:${resource}`;
    const result = await redis.set(lockKey, transactionId, 'EX', 30, 'NX');
    return result === 'OK';
  }

  private async releaseLock(resource: string, transactionId: string): Promise<boolean> {
    const lockKey = `lock:${resource}`;
    const currentHolder = await redis.get(lockKey);
    if (currentHolder === transactionId) {
      await redis.del(lockKey);
      return true;
    }
    return false;
  }

  private async updateTransactionState(transactionId: string, state: TwoPCState): Promise<void> {
    const txData = await this.getTransaction(transactionId);
    if (txData) {
      const tx = JSON.parse(txData) as DistributedTransaction;
      tx.state = state;
      await redis.setex(
        `${this.TRANSACTION_PREFIX}${transactionId}`,
        this.TIMEOUT_MS / 1000,
        JSON.stringify(tx)
      );
    }
  }

  private async getTransaction(transactionId: string): Promise<string | null> {
    return await redis.get(`${this.TRANSACTION_PREFIX}${transactionId}`);
  }

  // Recovery: Check for timed-out transactions and rollback
  async recoverTimedOutTransactions(): Promise<void> {
    const keys = await redis.keys(`${this.TRANSACTION_PREFIX}*`);
    for (const key of keys) {
      const data = await redis.get(key);
      if (data) {
        const tx = JSON.parse(data) as DistributedTransaction;
        const elapsed = Date.now() - tx.createdAt.getTime();
        if (elapsed > tx.timeoutMs && tx.state !== TwoPCState.COMMITTED && tx.state !== TwoPCState.ROLLED_BACK) {
          console.log(`Recovering timed-out transaction: ${tx.transactionId}`);
          await this.rollbackPhase(tx.transactionId);
        }
      }
    }
  }
}

export const coordinator = new TwoPhaseCommitCoordinator();

// Run recovery on startup
coordinator.recoverTimedOutTransactions().catch(console.error);
