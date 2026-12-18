import { describe, expect, it } from 'vitest';
import {
  calculateMemberBalances,
  simplifyDebts,
  splitEquallyInPaise,
} from '../src/domain/money';

describe('splitEquallyInPaise', () => {
  it('splits evenly divisible paise amounts equally', () => {
    const shares = splitEquallyInPaise(90000, ['u1', 'u2', 'u3']);
    expect(shares).toEqual([
      { userId: 'u1', amount: 30000 },
      { userId: 'u2', amount: 30000 },
      { userId: 'u3', amount: 30000 },
    ]);
  });

  it('distributes remainder paise so shares match ₹100.00 among 3 exact example', () => {
    const shares = splitEquallyInPaise(10000, ['u1', 'u2', 'u3']);
    expect(shares).toEqual([
      { userId: 'u1', amount: 3334 },
      { userId: 'u2', amount: 3333 },
      { userId: 'u3', amount: 3333 },
    ]);
    const total = shares.reduce((sum, s) => sum + s.amount, 0);
    expect(total).toBe(10000);
  });

  it('distributes multiple remainder paise deterministically', () => {
    const shares = splitEquallyInPaise(10002, ['u1', 'u2', 'u3', 'u4']);
    expect(shares.map((s) => s.amount)).toEqual([2501, 2501, 2500, 2500]);
    expect(shares.reduce((sum, s) => sum + s.amount, 0)).toBe(10002);
  });

  it('rejects non-integer, non-positive, duplicate, or <2 member inputs', () => {
    expect(() => splitEquallyInPaise(99.5, ['u1', 'u2'])).toThrow();
    expect(() => splitEquallyInPaise(0, ['u1', 'u2'])).toThrow();
    expect(() => splitEquallyInPaise(-100, ['u1', 'u2'])).toThrow();
    expect(() => splitEquallyInPaise(1000, ['u1'])).toThrow();
    expect(() => splitEquallyInPaise(1000, ['u1', 'u1'])).toThrow();
  });
});

describe('calculateMemberBalances', () => {
  it('computes positive balances for creditors and negative for debtors with zero sum', () => {
    const members = ['amit', 'riya', 'kabir'];
    const expenses = [
      {
        amount: 90000,
        paidBy: 'amit',
        shares: splitEquallyInPaise(90000, members),
      },
    ];

    const balances = calculateMemberBalances(members, expenses);
    expect(balances).toEqual({
      amit: 60000,
      riya: -30000,
      kabir: -30000,
    });

    const sum = Object.values(balances).reduce((acc, val) => acc + val, 0);
    expect(sum).toBe(0);
  });

  it('preserves zero-sum invariant across uneven splits and settlements', () => {
    const members = ['amit', 'riya', 'kabir'];
    const expenses = [
      {
        amount: 10000,
        paidBy: 'amit',
        shares: splitEquallyInPaise(10000, members), // 3334, 3333, 3333
      },
      {
        amount: 6000,
        paidBy: 'riya',
        shares: splitEquallyInPaise(6000, members), // 2000, 2000, 2000
      },
    ];

    const settlements = [{ fromUserId: 'kabir', toUserId: 'amit', amount: 4666 }];
    const balances = calculateMemberBalances(members, expenses, settlements);

    // Before settlement: amit = +10000 - 3334 - 2000 = +4666
    //                    riya = +6000 - 3333 - 2000 = +667
    //                    kabir = -3333 - 2000 = -5333
    // After kabir -> amit 4666: amit = 0, riya = +667, kabir = -667
    expect(balances).toEqual({
      amit: 0,
      riya: 667,
      kabir: -667,
    });
    expect(Object.values(balances).reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe('simplifyDebts', () => {
  it('produces minimal who-pays-whom suggestions', () => {
    const suggestions = simplifyDebts({
      amit: 60000,
      riya: -30000,
      kabir: -30000,
    });

    expect(suggestions).toEqual([
      { fromUserId: 'kabir', toUserId: 'amit', amount: 30000 },
      { fromUserId: 'riya', toUserId: 'amit', amount: 30000 },
    ]);
  });

  it('returns empty array when everyone is settled', () => {
    expect(simplifyDebts({ amit: 0, riya: 0, kabir: 0 })).toEqual([]);
  });
});
