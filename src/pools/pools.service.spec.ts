import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import type { Connection, Model } from 'mongoose';
import { GroupsService } from '../groups/groups.service.js';
import { PoolsService } from './pools.service.js';
import { Pool } from './schemas/pool.schema.js';
import { PoolMember } from './schemas/pool-member.schema.js';

describe('Pools group membership access', () => {
  it('blocks all operations for users outside the group', async () => {
    const userId = new Types.ObjectId().toString();
    const groupId = new Types.ObjectId();
    const poolId = new Types.ObjectId();
    const requireMembership = jest.fn().mockRejectedValue(new NotFoundException());
    const transaction = jest.fn();
    const create = jest.fn();
    const find = jest.fn();
    const aggregate = jest.fn();
    const service = new PoolsService(
      { transaction } as unknown as Connection,
      {
        find,
        findById: () => ({ exec: async () => ({ _id: poolId, groupId }) }),
      } as unknown as Model<Pool>,
      { create, find, aggregate } as unknown as Model<PoolMember>,
      { requireMembership } as unknown as GroupsService,
    );

    await expect(
      service.create(userId, groupId.toString(), { name: 'Quiniela' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.findByGroup(userId, groupId.toString()),
    ).rejects.toBeInstanceOf(NotFoundException);
    for (const method of ['findOne', 'join', 'findMembers'] as const) {
      await expect(service[method](userId, poolId.toString())).rejects.toBeInstanceOf(
        NotFoundException,
      );
    }

    expect(requireMembership).toHaveBeenCalledTimes(5);
    expect(requireMembership).toHaveBeenCalledWith(userId, groupId.toString());
    expect(transaction).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(find).not.toHaveBeenCalled();
    expect(aggregate).not.toHaveBeenCalled();
  });
});
