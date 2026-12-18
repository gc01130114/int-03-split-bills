import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ExpenseShareSubdoc {
  userId: Types.ObjectId;
  amount: number; // integer paise
}

export interface ExpenseDocument extends Document {
  groupId: Types.ObjectId;
  description: string;
  amount: number; // integer paise
  paidBy: Types.ObjectId;
  shares: ExpenseShareSubdoc[];
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const shareSchema = new Schema<ExpenseShareSubdoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amount: {
      type: Number,
      required: true,
      validate: {
        validator: (val: number) => Number.isSafeInteger(val) && val >= 0,
        message: 'Share amount must be a non-negative integer in paise.',
      },
    },
  },
  { _id: false }
);

const expenseSchema = new Schema<ExpenseDocument>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    description: { type: String, required: true, trim: true, maxlength: 150 },
    amount: {
      type: Number,
      required: true,
      validate: {
        validator: (val: number) => Number.isSafeInteger(val) && val >= 100 && val <= 10_000_000,
        message: 'Amount must be an integer in paise between 100 and 10000000.',
      },
    },
    paidBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    shares: { type: [shareSchema], required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

expenseSchema.index({ groupId: 1, createdAt: -1 });

export const ExpenseModel = mongoose.model<ExpenseDocument>('Expense', expenseSchema);
