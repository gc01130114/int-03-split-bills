import cors from 'cors';
import express from 'express';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { authRouter } from './routes/auth';
import { groupsRouter } from './routes/groups';
import { usersRouter } from './routes/users';

export function createApp(): express.Express {
  const app = express();

  app.use(
    cors({
      origin: env.clientOrigin,
      credentials: false,
    })
  );
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'int-03-split-bills' });
  });

  app.use('/auth', authRouter);
  app.use('/users', usersRouter);
  app.use('/groups', groupsRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  app.use(errorHandler);

  return app;
}
