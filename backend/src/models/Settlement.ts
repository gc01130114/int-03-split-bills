import mongoose, { Document, Schema, Types } from 'mongoose';

export interface SettlementDocument extends Document {
  groupId: Types.ObjectId;
  fromUserId: Types.ObjectId;
  toUserId: Types.ObjectId;
  amount: number; // integer paise
  note: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const settlementSchema = new Schema<SettlementDocument>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    fromUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    toUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amount: {
      type: Number,
      required: true,
      validate: {
        validator: (val: number) => Number.isSafeInteger(val) && val >= 1 && val <= 10_000_000,
        message: 'Settlement amount must be a positive integer in paise.',
      },
    },
    note: { type: String, trim: true, maxlength: 150, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

settlementSchema.index({ groupId: 1, createdAt: -1 });

export const SettlementModel = mongoose.model<SettlementDocument>('Settlement', settlementSchema);
