import { NotFoundException } from '@nestjs/common';
import type { Connection, Model } from 'mongoose';
import { Types } from 'mongoose';
import { GroupsService } from './groups.service.js';
import { Group } from './schemas/group.schema.js';
import { GroupMember } from './schemas/group-member.schema.js';

describe('Groups membership access', () => {
  it.each(['findOne', 'findMembers'] as const)(
    '%s rejects non-members before loading group data',
    async (method) => {
      const findById = jest.fn();
      const find = jest.fn();
      const findOne = jest.fn().mockReturnValue({
        select: () => ({ lean: () => ({ exec: async () => null }) }),
      });
      const service = new GroupsService(
        {} as Connection,
        { findById } as unknown as Model<Group>,
        { findOne, find } as unknown as Model<GroupMember>,
      );
      const userId = '507f1f77bcf86cd799439011';
      const groupId = '507f1f77bcf86cd799439012';

      await expect(service[method](userId, groupId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(findOne).toHaveBeenCalledWith({
        groupId: new Types.ObjectId(groupId),
        userId: new Types.ObjectId(userId),
      });
      expect(findById).not.toHaveBeenCalled();
      expect(find).not.toHaveBeenCalled();
    },
  );
});
