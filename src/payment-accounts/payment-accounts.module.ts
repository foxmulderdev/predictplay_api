import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { GroupMember, GroupMemberSchema } from '../groups/schemas/group-member.schema.js';
import { PoolMember, PoolMemberSchema } from '../pools/schemas/pool-member.schema.js';
import { Pool, PoolSchema } from '../pools/schemas/pool.schema.js';
import { PaymentAccountsController } from './payment-accounts.controller.js';
import { PaymentAccountsService } from './payment-accounts.service.js';
import { UserPaymentAccount, UserPaymentAccountSchema } from './user-payment-account.schema.js';

@Module({
  imports: [AuthModule, MongooseModule.forFeature([
    { name: UserPaymentAccount.name, schema: UserPaymentAccountSchema },
    { name: GroupMember.name, schema: GroupMemberSchema },
    { name: PoolMember.name, schema: PoolMemberSchema },
    { name: Pool.name, schema: PoolSchema },
  ])],
  controllers: [PaymentAccountsController],
  providers: [PaymentAccountsService],
})
export class PaymentAccountsModule {}
