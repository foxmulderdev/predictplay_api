import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type Connection, isObjectIdOrHexString, Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { randomBytes } from 'node:crypto';
import { GroupsService } from '../groups/groups.service.js';
import { Group } from '../groups/schemas/group.schema.js';
import { GroupMember, GroupRole } from '../groups/schemas/group-member.schema.js';
import { Pool, PoolStatus } from './schemas/pool.schema.js';
import { PoolInvite } from './schemas/pool-invite.schema.js';
import { PoolMember } from './schemas/pool-member.schema.js';

@Injectable()
export class PoolInvitesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(PoolInvite.name) private readonly invites: Model<PoolInvite>,
    @InjectModel(Pool.name) private readonly pools: Model<Pool>,
    @InjectModel(Group.name) private readonly groups: Model<Group>,
    @InjectModel(GroupMember.name) private readonly groupMembers: Model<GroupMember>,
    @InjectModel(PoolMember.name) private readonly poolMembers: Model<PoolMember>,
    private readonly groupsService: GroupsService,
  ) {}

  async create(userId: string, poolId: string) {
    if (!isObjectIdOrHexString(poolId)) throw new NotFoundException('Quiniela no encontrada');
    const pool = await this.pools.findById(poolId).exec();
    if (!pool) throw new NotFoundException('Quiniela no encontrada');
    const membership = await this.groupsService.requireMembership(userId, pool.groupId.toString());
    if (membership.role !== GroupRole.Owner) {
      throw new ForbiddenException('Solo el propietario del grupo puede generar invitaciones');
    }
    const filter = { poolId: pool._id, active: true };
    const existing = await this.invites.findOne(filter).exec();
    if (existing) return { token: existing.token };
    try {
      const invite = await this.invites.create({
        ...filter,
        token: randomBytes(32).toString('base64url'),
        createdBy: new Types.ObjectId(userId),
      });
      return { token: invite.token };
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        const invite = await this.invites.findOne(filter).exec();
        if (invite) return { token: invite.token };
      }
      throw error;
    }
  }

  async findOne(token: string) {
    const { pool, group } = await this.requireInvite(token);
    return {
      pool: { id: pool._id.toString(), name: pool.name, status: pool.status },
      group: { name: group.name },
    };
  }

  async accept(userId: string, token: string) {
    const userObjectId = new Types.ObjectId(userId);
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.connection.transaction(async (session) => {
          const { pool, group } = await this.requireInvite(token, session);
          if (pool.status !== PoolStatus.Active) {
            throw new ConflictException('La quiniela está finalizada.');
          }
          const groupFilter = { groupId: group._id, userId: userObjectId };
          const groupMember = await this.groupMembers.findOne(groupFilter).session(session).exec();
          if (!groupMember) {
            await this.groupMembers.create(
              [{ ...groupFilter, role: GroupRole.Member }],
              { session },
            );
          }
          const poolFilter = { poolId: pool._id, userId: userObjectId };
          const poolMember = await this.poolMembers.findOne(poolFilter).session(session).exec();
          if (!poolMember) {
            await this.poolMembers.create([poolFilter], { session });
          }
          return {
            poolId: pool._id.toString(),
            joinedGroup: !groupMember,
            joinedPool: !poolMember,
            alreadyParticipant: !!poolMember,
          };
        });
      } catch (error: unknown) {
        // A concurrent join can win either unique membership index. Retry the whole transaction.
        if (attempt < 2 && error instanceof Error && 'code' in error && error.code === 11000) {
          continue;
        }
        throw error;
      }
    }
  }

  private async requireInvite(token: string, session: ClientSession | null = null) {
    const invite = await this.invites.findOne({ token, active: true }).session(session).exec();
    if (!invite) throw new NotFoundException('Invitación no encontrada');
    const pool = await this.pools.findById(invite.poolId).session(session).exec();
    if (!pool) throw new NotFoundException('Quiniela no encontrada');
    const group = await this.groups.findById(pool.groupId).select('name').session(session).exec();
    if (!group) throw new NotFoundException('Grupo no encontrado');
    return { pool, group };
  }
}
