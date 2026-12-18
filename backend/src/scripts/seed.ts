import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { UserModel } from '../models/User';

export interface DemoUserSeed {
  name: string;
  email: string;
  password: string;
}

export const DEMO_USERS: DemoUserSeed[] = [
  { name: 'Amit Sharma', email: 'amit@example.com', password: 'password123' },
  { name: 'Riya Verma', email: 'riya@example.com', password: 'password123' },
  { name: 'Kabir Patel', email: 'kabir@example.com', password: 'password123' },
];

/**
 * Idempotently seeds the 3 demo users required by the assignment.
 */
export async function seedDemoUsers(): Promise<
  Array<{ id: string; name: string; email: string }>
> {
  const results: Array<{ id: string; name: string; email: string }> = [];

  for (const demo of DEMO_USERS) {
    const passwordHash = await bcrypt.hash(demo.password, 10);
    const user = await UserModel.findOneAndUpdate(
      { email: demo.email.toLowerCase() },
      {
        $set: {
          name: demo.name,
          email: demo.email.toLowerCase(),
          passwordHash,
        },
      },
      { upsert: true, new: true }
    );

    results.push({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
    });
  }

  return results;
}

async function runSeedCli(): Promise<void> {
  await connectDatabase(env.mongodbUri);
  try {
    const seeded = await seedDemoUsers();
    console.log('Seeded 3 demo users:');
    for (const user of seeded) {
      console.log(`- ${user.name} <${user.email}> (id: ${user.id})`);
    }
  } finally {
    await disconnectDatabase();
  }
}

if (require.main === module) {
  runSeedCli().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
