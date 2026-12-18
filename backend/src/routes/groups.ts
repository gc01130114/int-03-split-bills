import { NextFunction, Response, Router } from 'express';
import { Types } from 'mongoose';
import {
  calculateMemberBalances,
  MAX_EXPENSE_PAISE,
  MIN_EXPENSE_PAISE,
  simplifyDebts,
  splitEquallyInPaise,
} from '../domain/money';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { ExpenseModel } from '../models/Expense';
import { GroupDocument, GroupModel } from '../models/Group';
import { SettlementModel } from '../models/Settlement';
import { UserModel } from '../models/User';
import { badRequest, forbidden, notFound } from '../utils/errors';

export const groupsRouter = Router();

groupsRouter.use(requireAuth);

interface PublicUser {
  id: string;
  name: string;
  email: string;
}

function parseObjectId(id: string, label: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw badRequest(`Invalid ${label}.`);
  }
  return new Types.ObjectId(id);
}

async function loadGroupAndVerifyMembership(
  groupIdParam: string | string[],
  userId: string
): Promise<GroupDocument> {
  const rawId = Array.isArray(groupIdParam) ? groupIdParam[0] : groupIdParam;
  const groupId = parseObjectId(rawId, 'group ID');
  const group = await GroupModel.findById(groupId);
  if (!group) {
    throw notFound('Group not found.');
  }

  const isMember = group.memberIds.some((id) => id.toString() === userId);
  if (!isMember) {
    throw forbidden('Only members of this group can access or modify it.');
  }

  return group;
}

async function getMemberMap(memberIds: Types.ObjectId[]): Promise<Map<string, PublicUser>> {
  const users = await UserModel.find(
    { _id: { $in: memberIds } },
    { name: 1, email: 1 }
  ).lean();

  const map = new Map<string, PublicUser>();
  for (const user of users) {
    const id = user._id.toString();
    map.set(id, { id, name: user.name, email: user.email });
  }
  return map;
}

groupsRouter.post(
  '/',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const currentUserId = req.user!.userId;
      const { name, memberIds } = req.body ?? {};

      if (typeof name !== 'string' || !name.trim()) {
        throw badRequest('Group name is required.');
      }
      const trimmedName = name.trim();
      if (trimmedName.length > 100) {
        throw badRequest('Group name must be 100 characters or fewer.');
      }

      if (!Array.isArray(memberIds)) {
        throw badRequest('memberIds must be an array of user IDs.');
      }

      const rawIds = [currentUserId, ...memberIds];
      const uniqueIds: string[] = [];
      const seen = new Set<string>();

      for (const rawId of rawIds) {
        if (typeof rawId !== 'string' || !Types.ObjectId.isValid(rawId)) {
          throw badRequest('Every memberId must be a valid user ID.');
        }
        if (!seen.has(rawId)) {
          seen.add(rawId);
          uniqueIds.push(rawId);
        }
      }

      if (uniqueIds.length < 2) {
        throw badRequest('A group must have at least 2 distinct members.');
      }

      const objectIds = uniqueIds.map((id) => new Types.ObjectId(id));
      const existingUsers = await UserModel.find(
        { _id: { $in: objectIds } },
        { name: 1, email: 1 }
      ).lean();

      if (existingUsers.length !== uniqueIds.length) {
        throw badRequest('One or more selected members do not exist.');
      }

      const userMap = new Map<string, PublicUser>();
      for (const u of existingUsers) {
        userMap.set(u._id.toString(), {
          id: u._id.toString(),
          name: u.name,
          email: u.email,
        });
      }

      const group = await GroupModel.create({
        name: trimmedName,
        memberIds: objectIds,
        createdBy: new Types.ObjectId(currentUserId),
      });

      res.status(201).json({
        group: {
          id: group._id.toString(),
          name: group.name,
          members: uniqueIds.map((id) => userMap.get(id)!),
          createdBy: group.createdBy.toString(),
          createdAt: group.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

groupsRouter.get(
  '/',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const currentUserId = req.user!.userId;
      const groups = await GroupModel.find({
        memberIds: new Types.ObjectId(currentUserId),
      })
        .sort({ createdAt: -1, _id: -1 })
        .lean();

      const allMemberIds = Array.from(
        new Set(groups.flatMap((g) => g.memberIds.map((id) => id.toString())))
      ).map((id) => new Types.ObjectId(id));

      const memberMap = await getMemberMap(allMemberIds);
      const groupIds = groups.map((g) => g._id);

      const [allExpenses, allSettlements] = await Promise.all([
        ExpenseModel.find({ groupId: { $in: groupIds } }).lean(),
        SettlementModel.find({ groupId: { $in: groupIds } }).lean(),
      ]);

      const formattedGroups = groups.map((group) => {
        const gid = group._id.toString();
        const memberIdStrings = group.memberIds.map((id) => id.toString());
        const groupExpenses = allExpenses.filter((e) => e.groupId.toString() === gid);
        const groupSettlements = allSettlements.filter((s) => s.groupId.toString() === gid);

        const balances = calculateMemberBalances(
          memberIdStrings,
          groupExpenses.map((e) => ({
            amount: e.amount,
            paidBy: e.paidBy.toString(),
            shares: e.shares.map((s) => ({
              userId: s.userId.toString(),
              amount: s.amount,
            })),
          })),
          groupSettlements.map((s) => ({
            fromUserId: s.fromUserId.toString(),
            toUserId: s.toUserId.toString(),
            amount: s.amount,
          }))
        );

        const totalSpent = groupExpenses.reduce((sum, e) => sum + e.amount, 0);

        return {
          id: gid,
          name: group.name,
          members: memberIdStrings
            .map((id) => memberMap.get(id))
            .filter((u): u is PublicUser => Boolean(u)),
          expenseCount: groupExpenses.length,
          totalSpent,
          myBalance: balances[currentUserId] ?? 0,
          createdBy: group.createdBy.toString(),
          createdAt: group.createdAt,
        };
      });

      res.json({ groups: formattedGroups });
    } catch (err) {
      next(err);
    }
  }
);

groupsRouter.get(
  '/:id',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const group = await loadGroupAndVerifyMembership(req.params.id, req.user!.userId);
      const memberIdStrings = group.memberIds.map((id) => id.toString());
      const memberMap = await getMemberMap(group.memberIds);

      const [expenses, settlements] = await Promise.all([
        ExpenseModel.find({ groupId: group._id }).sort({ createdAt: -1, _id: -1 }).lean(),
        SettlementModel.find({ groupId: group._id }).sort({ createdAt: -1, _id: -1 }).lean(),
      ]);

      const balanceMap = calculateMemberBalances(
        memberIdStrings,
        expenses.map((e) => ({
          amount: e.amount,
          paidBy: e.paidBy.toString(),
          shares: e.shares.map((s) => ({
            userId: s.userId.toString(),
            amount: s.amount,
          })),
        })),
        settlements.map((s) => ({
          fromUserId: s.fromUserId.toString(),
          toUserId: s.toUserId.toString(),
          amount: s.amount,
        }))
      );

      const suggestions = simplifyDebts(balanceMap);

      const balances = memberIdStrings.map((userId) => {
        const user = memberMap.get(userId);
        return {
          userId,
          name: user?.name ?? 'Unknown',
          email: user?.email ?? '',
          balance: balanceMap[userId] ?? 0,
        };
      });

      res.json({
        group: {
          id: group._id.toString(),
          name: group.name,
          members: memberIdStrings
            .map((id) => memberMap.get(id))
            .filter((u): u is PublicUser => Boolean(u)),
          createdBy: group.createdBy.toString(),
          createdAt: group.createdAt,
        },
        balances,
        expenses: expenses.map((e) => {
          const paidById = e.paidBy.toString();
          return {
            id: e._id.toString(),
            description: e.description,
            amount: e.amount,
            paidBy: paidById,
            paidByName: memberMap.get(paidById)?.name ?? 'Unknown',
            shares: e.shares.map((s) => {
              const uid = s.userId.toString();
              return {
                userId: uid,
                userName: memberMap.get(uid)?.name ?? 'Unknown',
                amount: s.amount,
              };
            }),
            createdAt: e.createdAt,
          };
        }),
        settlements: settlements.map((s) => {
          const fromId = s.fromUserId.toString();
          const toId = s.toUserId.toString();
          return {
            id: s._id.toString(),
            fromUserId: fromId,
            fromUserName: memberMap.get(fromId)?.name ?? 'Unknown',
            toUserId: toId,
            toUserName: memberMap.get(toId)?.name ?? 'Unknown',
            amount: s.amount,
            note: s.note,
            createdAt: s.createdAt,
          };
        }),
        suggestions: suggestions.map((s) => ({
          fromUserId: s.fromUserId,
          fromUserName: memberMap.get(s.fromUserId)?.name ?? 'Unknown',
          toUserId: s.toUserId,
          toUserName: memberMap.get(s.toUserId)?.name ?? 'Unknown',
          amount: s.amount,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

groupsRouter.post(
  '/:id/expenses',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const currentUserId = req.user!.userId;
      const group = await loadGroupAndVerifyMembership(req.params.id, currentUserId);
      const { description, amount, paidBy } = req.body ?? {};

      if (typeof description !== 'string' || !description.trim()) {
        throw badRequest('Description is required.');
      }
      const trimmedDescription = description.trim();
      if (trimmedDescription.length > 150) {
        throw badRequest('Description must be 150 characters or fewer.');
      }

      if (
        typeof amount !== 'number' ||
        !Number.isSafeInteger(amount) ||
        amount < MIN_EXPENSE_PAISE ||
        amount > MAX_EXPENSE_PAISE
      ) {
        throw badRequest(
          'Amount must be an integer in paise between 100 (₹1.00) and 10000000 (₹1,00,000.00).'
        );
      }

      if (typeof paidBy !== 'string' || !Types.ObjectId.isValid(paidBy)) {
        throw badRequest('paidBy must be a valid user ID.');
      }

      const memberIdStrings = group.memberIds.map((id) => id.toString());
      if (!memberIdStrings.includes(paidBy)) {
        throw badRequest('paidBy must be a member of this group.');
      }

      const shares = splitEquallyInPaise(amount, memberIdStrings);

      const expense = await ExpenseModel.create({
        groupId: group._id,
        description: trimmedDescription,
        amount,
        paidBy: new Types.ObjectId(paidBy),
        shares: shares.map((s) => ({
          userId: new Types.ObjectId(s.userId),
          amount: s.amount,
        })),
        createdBy: new Types.ObjectId(currentUserId),
      });

      const memberMap = await getMemberMap(group.memberIds);

      res.status(201).json({
        expense: {
          id: expense._id.toString(),
          description: expense.description,
          amount: expense.amount,
          paidBy,
          paidByName: memberMap.get(paidBy)?.name ?? 'Unknown',
          shares: shares.map((s) => ({
            userId: s.userId,
            userName: memberMap.get(s.userId)?.name ?? 'Unknown',
            amount: s.amount,
          })),
          createdAt: expense.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

groupsRouter.post(
  '/:id/settlements',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const currentUserId = req.user!.userId;
      const group = await loadGroupAndVerifyMembership(req.params.id, currentUserId);
      const { fromUserId, toUserId, amount, note } = req.body ?? {};

      if (typeof fromUserId !== 'string' || !Types.ObjectId.isValid(fromUserId)) {
        throw badRequest('fromUserId must be a valid user ID.');
      }
      if (typeof toUserId !== 'string' || !Types.ObjectId.isValid(toUserId)) {
        throw badRequest('toUserId must be a valid user ID.');
      }
      if (fromUserId === toUserId) {
        throw badRequest('Payer and receiver must be different group members.');
      }

      const memberIdStrings = group.memberIds.map((id) => id.toString());
      if (!memberIdStrings.includes(fromUserId) || !memberIdStrings.includes(toUserId)) {
        throw badRequest('Both settlement participants must be members of this group.');
      }

      if (
        typeof amount !== 'number' ||
        !Number.isSafeInteger(amount) ||
        amount < 1 ||
        amount > MAX_EXPENSE_PAISE
      ) {
        throw badRequest(
          'Settlement amount must be an integer in paise between 1 and 10000000.'
        );
      }

      const trimmedNote = typeof note === 'string' ? note.trim() : '';
      if (trimmedNote.length > 150) {
        throw badRequest('Settlement note must be 150 characters or fewer.');
      }

      const settlement = await SettlementModel.create({
        groupId: group._id,
        fromUserId: new Types.ObjectId(fromUserId),
        toUserId: new Types.ObjectId(toUserId),
        amount,
        note: trimmedNote,
        createdBy: new Types.ObjectId(currentUserId),
      });

      const memberMap = await getMemberMap(group.memberIds);

      res.status(201).json({
        settlement: {
          id: settlement._id.toString(),
          fromUserId,
          fromUserName: memberMap.get(fromUserId)?.name ?? 'Unknown',
          toUserId,
          toUserName: memberMap.get(toUserId)?.name ?? 'Unknown',
          amount: settlement.amount,
          note: settlement.note,
          createdAt: settlement.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);
