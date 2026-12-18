import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT ?? 4000),
  mongodbUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/split_bills_int03',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-local-int03-split-bills-secret-key',
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
};
