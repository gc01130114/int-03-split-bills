export const MIN_EXPENSE_PAISE = 100; // ₹1.00
export const MAX_EXPENSE_PAISE = 10_000_000; // ₹1,00,000.00

export interface ExpenseShare {
  userId: string;
  amount: number; // integer paise
}

export interface ExpenseInput {
  amount: number; // integer paise
  paidBy: string;
  shares: ExpenseShare[];
}

export interface SettlementInput {
  fromUserId: string;
  toUserId: string;
  amount: number; // integer paise
}

export interface DebtSuggestion {
  fromUserId: string;
  toUserId: string;
  amount: number; // integer paise
}

/**
 * Splits an integer paise amount equally across members.
 * Any leftover remainder paise are distributed +1 paise each to the first `remainder`
 * members so the resulting shares always sum to the exact total.
 */
export function splitEquallyInPaise(
  totalPaise: number,
  memberIds: string[]
): ExpenseShare[] {
  if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) {
    throw new Error('totalPaise must be a positive safe integer.');
  }

  const uniqueMembers = Array.from(new Set(memberIds));
  if (uniqueMembers.length !== memberIds.length) {
    throw new Error('memberIds must not contain duplicates.');
  }
  if (uniqueMembers.length < 2) {
    throw new Error('At least 2 members are required to split an expense.');
  }

  const count = uniqueMembers.length;
  const baseShare = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;

  const shares = uniqueMembers.map((userId, index) => ({
    userId,
    amount: baseShare + (index < remainder ? 1 : 0),
  }));

  const allocatedSum = shares.reduce((sum, s) => sum + s.amount, 0);
  if (allocatedSum !== totalPaise) {
    throw new Error(`Split invariant violated: ${allocatedSum} !== ${totalPaise}`);
  }

  return shares;
}

/**
 * Calculates net balance in paise for every member in a group.
 * Positive balance = others owe this member.
 * Negative balance = this member owes others.
 * Invariant: sum of all member balances is always 0.
 */
export function calculateMemberBalances(
  memberIds: string[],
  expenses: ExpenseInput[],
  settlements: SettlementInput[] = []
): Record<string, number> {
  const balances: Record<string, number> = {};
  for (const id of memberIds) {
    balances[id] = 0;
  }

  for (const expense of expenses) {
    if (!Number.isSafeInteger(expense.amount) || expense.amount <= 0) {
      throw new Error('Expense amount must be a positive safe integer in paise.');
    }
    if (!(expense.paidBy in balances)) {
      throw new Error(`Payer ${expense.paidBy} is not a member of the group.`);
    }

    balances[expense.paidBy] += expense.amount;

    let shareSum = 0;
    for (const share of expense.shares) {
      if (!(share.userId in balances)) {
        throw new Error(`Share member ${share.userId} is not a member of the group.`);
      }
      if (!Number.isSafeInteger(share.amount) || share.amount < 0) {
        throw new Error('Share amount must be a non-negative safe integer in paise.');
      }
      balances[share.userId] -= share.amount;
      shareSum += share.amount;
    }

    if (shareSum !== expense.amount) {
      throw new Error(`Expense shares (${shareSum}) do not equal amount (${expense.amount}).`);
    }
  }

  for (const settlement of settlements) {
    if (!Number.isSafeInteger(settlement.amount) || settlement.amount <= 0) {
      throw new Error('Settlement amount must be a positive safe integer in paise.');
    }
    if (!(settlement.fromUserId in balances) || !(settlement.toUserId in balances)) {
      throw new Error('Settlement participants must be members of the group.');
    }
    if (settlement.fromUserId === settlement.toUserId) {
      throw new Error('Settlement cannot be from a user to themselves.');
    }

    // Payer's debt decreases (balance moves toward positive)
    balances[settlement.fromUserId] += settlement.amount;
    // Receiver's owed credit decreases (balance moves toward negative)
    balances[settlement.toUserId] -= settlement.amount;
  }

  return balances;
}

/**
 * Generates simplified "who pays whom" settlement suggestions using a greedy
 * matching of largest debtor to largest creditor.
 */
export function simplifyDebts(balances: Record<string, number>): DebtSuggestion[] {
  const debtors: Array<{ userId: string; amount: number }> = [];
  const creditors: Array<{ userId: string; amount: number }> = [];

  for (const [userId, balance] of Object.entries(balances)) {
    if (balance < 0) {
      debtors.push({ userId, amount: -balance });
    } else if (balance > 0) {
      creditors.push({ userId, amount: balance });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));
  creditors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));

  const suggestions: DebtSuggestion[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const transfer = Math.min(debtor.amount, creditor.amount);

    if (transfer > 0) {
      suggestions.push({
        fromUserId: debtor.userId,
        toUserId: creditor.userId,
        amount: transfer,
      });
    }

    debtor.amount -= transfer;
    creditor.amount -= transfer;

    if (debtor.amount === 0) i += 1;
    if (creditor.amount === 0) j += 1;
  }

  return suggestions;
}
