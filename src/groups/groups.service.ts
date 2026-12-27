import { randomBytes } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type Connection, isObjectIdOrHexString, Model, Types } from 'mongoose';
import { User } from '../users/schemas/user.schema.js';
import { CreateGroupDto } from './dto/create-group.dto.js';
import { Group, toPublicGroup } from './schemas/group.schema.js';
import { GroupMember, GroupRole } from './schemas/group-member.schema.js';
import { UserRole } from '../users/user-role.enum.js';
import { PushService } from '../push/push.service.js';

@Injectable()
export class GroupsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Group.name) private readonly groups: Model<Group>,
    @InjectModel(GroupMember.name) private readonly members: Model<GroupMember>,
    private readonly push: PushService,
  ) { }

  async create(userId: string, dto: CreateGroupDto) {
    const userObjectId = new Types.ObjectId(userId);
    try {
      // Atlas supports transactions: both documents commit or neither does.
      return await this.connection.transaction(async (session) => {
        const [group] = await this.groups.create(
          [
            {
              name: dto.name,
              description: dto.description,
              ownerId: userObjectId,
              inviteCode: randomBytes(9).toString('base64url'),
            },
          ],
          { session },
        );
        await this.members.create(
          [{ groupId: group._id, userId: userObjectId, role: GroupRole.Owner }],
          { session },
        );
        return { ...toPublicGroup(group), role: GroupRole.Owner };
      });
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new ConflictException('No se pudo crear el grupo; intenta de nuevo');
      }
      throw error;
    }
  }

  async findMine(userId: string) {
    const memberships = await this.members
      .find({ userId: new Types.ObjectId(userId) })
      .select('groupId role')
      .lean()
      .exec();
    const roles = new Map(
      memberships.map((member) => [member.groupId.toString(), member.role]),
    );
    const groups = await this.groups
      .find({ _id: { $in: memberships.map((member) => member.groupId) } })
      .sort({ createdAt: -1 })
      .exec();
    return groups.map((group) => ({
      ...toPublicGroup(group),
      role: roles.get(group._id.toString()),
    }));
  }

  async findOne(userId: string, groupId: string) {
    const membership = await this.requireMembership(userId, groupId);
    const group = await this.groups.findById(groupId).exec();
    if (!group) throw new NotFoundException('Grupo no encontrado');
    const memberCount = await this.members
      .countDocuments({ groupId: new Types.ObjectId(groupId) })
      .exec();
    return { ...toPublicGroup(group), role: membership.role, memberCount };
  }

  async rename(userId: string, groupId: string, name: string) {
    const membership = await this.requireMembership(userId, groupId);
    if (membership.role !== GroupRole.Owner) {
      throw new ForbiddenException('Solo el propietario puede cambiar el nombre del grupo.');
    }
    const group = await this.groups.findOneAndUpdate(
      { _id: groupId, ownerId: userId },
      { $set: { name } },
      { returnDocument: 'after', runValidators: true },
    ).select('name').exec();
    if (!group) throw new NotFoundException('Grupo no encontrado');
    return { name: group.name };
  }

  async findMembers(userId: string, groupId: string, role: UserRole = UserRole.User) {
    if (!isObjectIdOrHexString(groupId)) throw new NotFoundException('Grupo no encontrado');
    if (role !== UserRole.Admin) {
      const membership = await this.requireMembership(userId, groupId);
      if (membership.role !== GroupRole.Owner) throw new ForbiddenException('Solo admin o propietario del grupo puede consultar los miembros');
    }
    const members = await this.members
      .find({ groupId: new Types.ObjectId(groupId) })
      .select('userId role joinedAt')
      .populate<{
        userId: (Pick<User, 'name' | 'email'> & { _id: Types.ObjectId }) | null;
      }>({
        path: 'userId',
        select: '_id name email',
      })
      .sort({ joinedAt: 1 })
      .exec();
    const pushState = await this.push.groupMemberPushState(groupId, members.flatMap(member => member.userId ? [member.userId._id] : []));
    return members.flatMap((member) =>
      member.userId
        ? [{
          id: member.userId._id.toString(),
          name: member.userId.name,
          email: member.userId.email,
          role: member.role,
          joinedAt: member.joinedAt,
          ...(pushState.get(member.userId._id.toString()) ?? { hasActivePushSubscription: false, pushPoolId: null }),
        }]
        : [],
    );
  }

  async join(userId: string, inviteCode: string) {
    const group = await this.groups.findOne({ inviteCode }).exec();
    if (!group) throw new NotFoundException('Código de invitación no encontrado');
    try {
      await this.members.create({
        groupId: group._id,
        userId: new Types.ObjectId(userId),
        role: GroupRole.Member,
      });
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new ConflictException('Ya perteneces al grupo');
      }
      throw error;
    }
    return { ...toPublicGroup(group), role: GroupRole.Member };
  }

  async requireMembership(userId: string, groupId: string) {
    if (!isObjectIdOrHexString(groupId)) {
      throw new NotFoundException('Grupo no encontrado');
    }
    const membership = await this.members
      .findOne({
        groupId: new Types.ObjectId(groupId),
        userId: new Types.ObjectId(userId),
      })
      .select('role')
      .lean()
      .exec();
    if (!membership) throw new NotFoundException('Grupo no encontrado');
    return membership;
  }
}
