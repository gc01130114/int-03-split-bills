import bcrypt from 'bcryptjs';
import { NextFunction, Request, Response, Router } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { UserModel } from '../models/User';
import { badRequest, unauthorized } from '../utils/errors';

export const authRouter = Router();

authRouter.post(
  '/login',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, password } = req.body ?? {};

      if (typeof email !== 'string' || !email.trim()) {
        throw badRequest('Email is required.');
      }
      if (typeof password !== 'string' || !password) {
        throw badRequest('Password is required.');
      }

      const normalizedEmail = email.trim().toLowerCase();
      const user = await UserModel.findOne({ email: normalizedEmail });
      if (!user) {
        throw unauthorized('Invalid email or password.');
      }

      const passwordMatches = await bcrypt.compare(password, user.passwordHash);
      if (!passwordMatches) {
        throw unauthorized('Invalid email or password.');
      }

      const payload = {
        userId: user._id.toString(),
        email: user.email,
        name: user.name,
      };

      const token = jwt.sign(payload, env.jwtSecret, { expiresIn: '7d' });

      res.json({
        token,
        user: {
          id: payload.userId,
          name: user.name,
          email: user.email,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);
