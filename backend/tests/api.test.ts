import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import { ExpenseModel } from '../src/models/Expense';
import { GroupModel } from '../src/models/Group';
import { SettlementModel } from '../src/models/Settlement';
import { UserModel } from '../src/models/User';
import { DEMO_USERS, seedDemoUsers } from '../src/scripts/seed';

const TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017/split_bills_int03_test';

describe('Split Bills REST API', () => {
  const app = createApp();
  let users: Array<{ id: string; name: string; email: string }> = [];
  let amitToken = '';
  let riyaToken = '';
  let kabirToken = '';

  beforeAll(async () => {
    await connectDatabase(TEST_MONGODB_URI);
  });

  beforeEach(async () => {
    await Promise.all([
      ExpenseModel.deleteMany({}),
      SettlementModel.deleteMany({}),
      GroupModel.deleteMany({}),
      UserModel.deleteMany({}),
    ]);

    users = await seedDemoUsers();

    const [amitLogin, riyaLogin, kabirLogin] = await Promise.all(
      DEMO_USERS.map((demo) =>
        request(app)
          .post('/auth/login')
          .send({ email: demo.email, password: demo.password })
      )
    );

    amitToken = amitLogin.body.token;
    riyaToken = riyaLogin.body.token;
    kabirToken = kabirLogin.body.token;
  });

  afterAll(async () => {
    await Promise.all([
      ExpenseModel.deleteMany({}),
      SettlementModel.deleteMany({}),
      GroupModel.deleteMany({}),
      UserModel.deleteMany({}),
    ]);
    await disconnectDatabase();
  });

  it('logs in seeded user with JWT and rejects invalid credentials', async () => {
    const okRes = await request(app)
      .post('/auth/login')
      .send({ email: DEMO_USERS[0].email, password: DEMO_USERS[0].password });
    expect(okRes.status).toBe(200);
    expect(okRes.body.token).toBeTruthy();
    expect(okRes.body.user.email).toBe(DEMO_USERS[0].email);

    const badRes = await request(app)
      .post('/auth/login')
      .send({ email: DEMO_USERS[0].email, password: 'wrong-password' });
    expect(badRes.status).toBe(401);
  });

  it('enforces group membership minimum (2) and creator auto-membership', async () => {
    const amit = users.find((u) => u.email === 'amit@example.com')!;
    const riya = users.find((u) => u.email === 'riya@example.com')!;

    // Only creator -> 400
    const tooFew = await request(app)
      .post('/groups')
      .set('Authorization', `Bearer ${amitToken}`)
      .send({ name: 'Solo Trip', memberIds: [amit.id] });
    expect(tooFew.status).toBe(400);

    // Creator + Riya (creator omitted from memberIds, should still be included)
    const created = await request(app)
      .post('/groups')
      .set('Authorization', `Bearer ${amitToken}`)
      .send({ name: 'Goa Trip', memberIds: [riya.id] });
    expect(created.status).toBe(201);
    expect(created.body.group.members.map((m: { id: string }) => m.id)).toEqual([
      amit.id,
      riya.id,
    ]);

    // Kabir does not belong to Goa Trip
    const kabirGroups = await request(app)
      .get('/groups')
      .set('Authorization', `Bearer ${kabirToken}`);
    expect(kabirGroups.status).toBe(200);
    expect(kabirGroups.body.groups).toHaveLength(0);

    const riyaGroups = await request(app)
      .get('/groups')
      .set('Authorization', `Bearer ${riyaToken}`);
    expect(riyaGroups.status).toBe(200);
    expect(riyaGroups.body.groups).toHaveLength(1);
  });

  it('enforces 403 for non-members and 400 for invalid expense amounts/payers', async () => {
    const amit = users.find((u) => u.email === 'amit@example.com')!;
    const riya = users.find((u) => u.email === 'riya@example.com')!;
    const kabir = users.find((u) => u.email === 'kabir@example.com')!;

    const groupRes = await request(app)
      .post('/groups')
      .set('Authorization', `Bearer ${amitToken}`)
      .send({ name: 'Pune Weekend', memberIds: [riya.id] });
    const groupId = groupRes.body.group.id;

    // Kabir is not a member -> 403 on GET and POST
    const nonMemberGet = await request(app)
      .get(`/groups/${groupId}`)
      .set('Authorization', `Bearer ${kabirToken}`);
    expect(nonMemberGet.status).toBe(403);

    const nonMemberPost = await request(app)
      .post(`/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${kabirToken}`)
      .send({ description: 'Snacks', amount: 5000, paidBy: amit.id });
    expect(nonMemberPost.status).toBe(403);

    // Float amount -> 400
    const floatRes = await request(app)
      .post(`/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${amitToken}`)
      .send({ description: 'Tea', amount: 150.5, paidBy: amit.id });
    expect(floatRes.status).toBe(400);

    // Below ₹1 (100 paise) -> 400
    const tooSmall = await request(app)
      .post(`/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${amitToken}`)
      .send({ description: 'Mint', amount: 99, paidBy: amit.id });
    expect(tooSmall.status).toBe(400);

    // Above ₹1,00,000 (10000000 paise) -> 400
    const tooLarge = await request(app)
      .post(`/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${amitToken}`)
      .send({ description: 'Flight', amount: 10000001, paidBy: amit.id });
    expect(tooLarge.status).toBe(400);

    // paidBy not a member -> 400
    const badPayer = await request(app)
      .post(`/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${amitToken}`)
      .send({ description: 'Cab', amount: 50000, paidBy: kabir.id });
    expect(badPayer.status).toBe(400);
  });

  it('tracks newest-first expenses, exact paise split, balances, and settlements', async () => {
    const amit = users.find((u) => u.email === 'amit@example.com')!;
    const riya = users.find((u) => u.email === 'riya@example.com')!;
    const kabir = users.find((u) => u.email === 'kabir@example.com')!;

    const groupRes = await request(app)
      .post('/groups')
      .set('Authorization', `Bearer ${amitToken}`)
      .send({ name: 'Goa Trip', memberIds: [riya.id, kabir.id] });
    const groupId = groupRes.body.group.id;

    // Expense 1: ₹100.00 (10000 paise) paid by Amit -> 3334, 3333, 3333
    const e1 = await request(app)
      .post(`/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${amitToken}`)
      .send({ description: 'Breakfast', amount: 10000, paidBy: amit.id });
    expect(e1.status).toBe(201);

    // Expense 2: ₹900.00 (90000 paise) paid by Amit -> 30000, 30000, 30000
    const e2 = await request(app)
      .post(`/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${riyaToken}`)
      .send({ description: 'Dinner', amount: 90000, paidBy: amit.id });
    expect(e2.status).toBe(201);

    const details = await request(app)
      .get(`/groups/${groupId}`)
      .set('Authorization', `Bearer ${kabirToken}`);
    expect(details.status).toBe(200);
    // Newest first
    expect(details.body.expenses.map((e: { description: string }) => e.description)).toEqual([
      'Dinner',
      'Breakfast',
    ]);

    const balanceMap = Object.fromEntries(
      details.body.balances.map((b: { userId: string; balance: number }) => [
        b.userId,
        b.balance,
      ])
    );
    expect(balanceMap[amit.id]).toBe(66666);
    expect(balanceMap[riya.id]).toBe(-33333);
    expect(balanceMap[kabir.id]).toBe(-33333);

    // Riya settles ₹333.33 with Amit
    const settleRes = await request(app)
      .post(`/groups/${groupId}/settlements`)
      .set('Authorization', `Bearer ${riyaToken}`)
      .send({
        fromUserId: riya.id,
        toUserId: amit.id,
        amount: 33333,
        note: 'Paid via UPI',
      });
    expect(settleRes.status).toBe(201);

    const afterSettle = await request(app)
      .get(`/groups/${groupId}`)
      .set('Authorization', `Bearer ${amitToken}`);
    expect(afterSettle.status).toBe(200);
    expect(afterSettle.body.suggestions).toEqual([
      {
        fromUserId: kabir.id,
        fromUserName: 'Kabir Patel',
        toUserId: amit.id,
        toUserName: 'Amit Sharma',
        amount: 33333,
      },
    ]);
  });
});
