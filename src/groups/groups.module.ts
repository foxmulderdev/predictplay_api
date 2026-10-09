import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { GroupsController } from './groups.controller.js';
import { GroupsService } from './groups.service.js';
import { Group, GroupSchema } from './schemas/group.schema.js';
import { GroupMember, GroupMemberSchema } from './schemas/group-member.schema.js';
import { PushModule } from '../push/push.module.js';

@Module({
  imports: [
    AuthModule,
    PushModule,
    MongooseModule.forFeature([
      { name: Group.name, schema: GroupSchema },
      { name: GroupMember.name, schema: GroupMemberSchema },
    ]),
  ],
  controllers: [GroupsController],
  providers: [GroupsService],
  exports: [GroupsService],
})
export class GroupsModule {}
