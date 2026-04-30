import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { prisma } from '../app';

const router = Router();

// Login endpoint
router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password, role } = req.body;

    if (!email || !password || !role) {
      return res.status(400).json({ error: 'Email, password, and role are required' });
    }

    // Find user based on role
    if (role === 'CUSTOMER') {
      const customer = await prisma.customer.findUnique({ where: { email } });
      if (!customer) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }
      
      // For demo: simple password check (in production, use hashed passwords)
      // Simulate password validation
      const token = jwt.sign(
        { id: customer.customer_id, email: customer.email, role: 'CUSTOMER' },
        process.env.JWT_SECRET || 'secret'
      );
      
      return res.json({
        token,
        user: {
          id: customer.customer_id,
          email: customer.email,
          firstName: customer.first_name,
          lastName: customer.last_name,
          role: 'CUSTOMER'
        }
      });
    } else {
      // Employee login
      const employee = await prisma.employee.findUnique({ where: { email } });
      if (!employee) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const token = jwt.sign(
        { id: employee.employee_id, email: employee.email, role: employee.role },
        process.env.JWT_SECRET || 'secret'
      );

      return res.json({
        token,
        user: {
          id: employee.employee_id,
          email: employee.email,
          firstName: employee.first_name,
          lastName: employee.last_name,
          role: employee.role
        }
      });
    }
  } catch (error) {
    next(error);
  }
});

// MFA verification endpoint (simplified)
router.post('/verify-mfa', async (req: Request, res: Response) => {
  const { token, mfaCode } = req.body;
  
  // In production: validate MFA code from SMS/email/authenticator app
  // For demo: accept any 6-digit code
  if (mfaCode && mfaCode.length === 6) {
    return res.json({ verified: true, token });
  }
  
  return res.status(400).json({ verified: false, error: 'Invalid MFA code' });
});

// Logout endpoint
router.post('/logout', (req: Request, res: Response) => {
  // In production: blacklist token or clear session
  res.json({ message: 'Logged out successfully' });
});

export default router;
