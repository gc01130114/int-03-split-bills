import mongoose, { Document, Schema, Types } from 'mongoose';

export interface GroupDocument extends Document {
  name: string;
  memberIds: Types.ObjectId[];
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const groupSchema = new Schema<GroupDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    memberIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
      required: true,
      validate: {
        validator: (ids: Types.ObjectId[]) => ids.length >= 2,
        message: 'A group must have at least 2 members.',
      },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

groupSchema.index({ memberIds: 1, createdAt: -1 });

export const GroupModel = mongoose.model<GroupDocument>('Group', groupSchema);
