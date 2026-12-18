import { NextFunction, Response, Router } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { UserModel } from '../models/User';

export const usersRouter = Router();

usersRouter.use(requireAuth);

usersRouter.get(
  '/',
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const users = await UserModel.find({}, { name: 1, email: 1 }).sort({ name: 1 }).lean();
      res.json({
        users: users.map((u) => ({
          id: u._id.toString(),
          name: u.name,
          email: u.email,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);
