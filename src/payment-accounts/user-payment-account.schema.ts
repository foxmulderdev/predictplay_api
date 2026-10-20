import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ timestamps: true })
export class UserPaymentAccount {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @Prop({ required: true, maxlength: 150 })
  holder: string;

  @Prop({ required: true, maxlength: 100 })
  bank: string;

  @Prop({ required: true, select: false })
  encryptedClabe: string;

  @Prop({ required: true, match: /^[0-9]{4}$/ })
  last4: string;
}

export const UserPaymentAccountSchema = SchemaFactory.createForClass(UserPaymentAccount);
