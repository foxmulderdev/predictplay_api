import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type Connection, type HydratedDocument, Model, type PipelineStage, Types } from 'mongoose';
import { createHash, randomUUID } from 'node:crypto';
import { Group } from '../groups/schemas/group.schema.js';
import { GroupMember, GroupRole } from '../groups/schemas/group-member.schema.js';
import { Pool } from '../pools/schemas/pool.schema.js';
import { PoolMember } from '../pools/schemas/pool-member.schema.js';
import { User } from '../users/schemas/user.schema.js';
import { UserRole } from '../users/user-role.enum.js';
import { toObjectId } from '../common/catalog.utils.js';
import { PushService, PUSH_PLATFORMS } from './push.service.js';
import { PushSubscription } from './schemas/push-subscription.schema.js';
import { CustomPush, type CustomPushTarget } from './schemas/custom-push.schema.js';
import { CustomPushRecipientsDto, CustomPushScopeDto, SendCustomPushDto } from './dto/custom-push.dto.js';

@Injectable()
export class CustomPushService {
  private readonly logger = new Logger(CustomPushService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly push: PushService,
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Group.name) private readonly groups: Model<Group>,
    @InjectModel(GroupMember.name) private readonly groupMembers: Model<GroupMember>,
    @InjectModel(Pool.name) private readonly pools: Model<Pool>,
    @InjectModel(PoolMember.name) private readonly poolMembers: Model<PoolMember>,
    @InjectModel(PushSubscription.name) private readonly subscriptions: Model<PushSubscription>,
    @InjectModel(CustomPush.name) private readonly messages: Model<CustomPush>,
  ) {}

  private diagnostic(message: string, details: Record<string, string | number>): void {
    if (this.config.get<string>('PUSH_DIAGNOSTICS_ENABLED') !== 'true') return;
    this.logger.debug(`${message} ${Object.entries(details).map(([key, value]) => `${key}=${value}`).join(' ')}`);
  }

  private async authorize(actorId: Types.ObjectId, scope: string, scopeId: string) {
    const user = await this.users.findById(actorId).select('role').exec();
    if (!user) throw new ForbiddenException();
    const admin = user.role === UserRole.Admin;
    if (scope === 'global') {
      if (scopeId !== 'all') throw new BadRequestException('scopeId debe ser all');
      if (!admin || this.config.get<string>('PUSH_CUSTOM_GLOBAL_ENABLED') !== 'true') throw new ForbiddenException('Envío global deshabilitado o no autorizado');
    } else if (scope === 'self') {
      if (scopeId !== 'self') throw new BadRequestException('scopeId debe ser self');
      if (!admin && !await this.groupMembers.exists({ userId: actorId, role: GroupRole.Owner })) throw new ForbiddenException();
    } else {
      const id = toObjectId(scopeId);
      let groupId = id;
      if (scope === 'pool') {
        const pool = await this.pools.findById(id).select('groupId').exec();
        if (!pool) throw new NotFoundException('Quiniela no encontrada');
        groupId = pool.groupId;
      } else if (scope !== 'group') throw new BadRequestException('Ámbito inválido');
      if (!await this.groups.exists({ _id: groupId })) throw new NotFoundException('Grupo no encontrado');
      if (!admin && !await this.groupMembers.exists({ groupId, userId: actorId, role: GroupRole.Owner })) throw new ForbiddenException();
    }
    return admin ? 'admin' : 'owner';
  }

  private async eligible(actorId: Types.ObjectId, scope: string, scopeId: string, selected?: string[]): Promise<PipelineStage[]> {
    let ids: Types.ObjectId[] | undefined;
    if (scope === 'self') ids = [actorId];
    if (scope === 'group') ids = await this.groupMembers.distinct('userId', { groupId: toObjectId(scopeId) });
    if (scope === 'pool') ids = await this.poolMembers.distinct('userId', { poolId: toObjectId(scopeId) });
    if (selected) {
      const selection = new Set(selected);
      ids = ids ? ids.filter((id) => selection.has(id.toString())) : selected.map(toObjectId);
    }
    return [
      { $match: { platform: { $in: PUSH_PLATFORMS }, ...(ids ? { userId: { $in: ids } } : {}) } },
      { $lookup: { from: this.users.collection.name, localField: 'userId', foreignField: '_id', as: 'user' } },
      { $match: { 'user.pushNotificationsEnabled': true } },
      // Unique endpointHash index is also enforced by subscription registration.
      { $group: { _id: '$endpointHash', subscription: { $first: '$$ROOT' } } },
      { $replaceRoot: { newRoot: '$subscription' } },
    ];
  }

  async recipients(actor: string, poolId: string, dto: CustomPushRecipientsDto) {
    const actorId = toObjectId(actor);
    await this.authorize(actorId, 'pool', poolId);
    const search = (dto.search ?? '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const [result] = await this.subscriptions.aggregate<{
      items: { userId: string; name: string; devices: number }[]; total: { count: number }[];
    }>([
      ...await this.eligible(actorId, 'pool', poolId),
      { $match: { 'user.name': { $regex: search, $options: 'i' } } },
      { $group: { _id: '$userId', name: { $first: { $arrayElemAt: ['$user.name', 0] } }, devices: { $sum: 1 } } },
      { $facet: {
        items: [{ $sort: { name: 1, _id: 1 } }, { $skip: (dto.page - 1) * dto.pageSize }, { $limit: dto.pageSize },
          { $project: { _id: 0, userId: { $toString: '$_id' }, name: 1, devices: 1 } }],
        total: [{ $count: 'count' }],
      } },
    ]);
    return { items: result?.items ?? [], total: result?.total[0]?.count ?? 0, page: dto.page, pageSize: dto.pageSize };
  }

  private async validateSelection(actorId: Types.ObjectId, scope: string, scopeId: string, selected: string[]) {
    const users = await this.subscriptions.aggregate<{ _id: Types.ObjectId }>([
      ...await this.eligible(actorId, scope, scopeId, selected), { $group: { _id: '$userId' } },
    ]);
    if (users.length !== selected.length) {
      // Same response for absent, foreign, opted-out and unsubscribed users.
      throw new ForbiddenException('La selección contiene destinatarios no autorizados o no elegibles');
    }
  }

  async count(actor: string, dto: CustomPushScopeDto) {
    const actorId = toObjectId(actor);
    await this.authorize(actorId, dto.scope, dto.scopeId);
    const [counts] = await this.subscriptions.aggregate<{ eligibleUsers: number; devices: number }>([
      ...await this.eligible(actorId, dto.scope, dto.scopeId),
      { $group: { _id: '$userId', devices: { $sum: 1 } } },
      { $group: { _id: null, eligibleUsers: { $sum: 1 }, devices: { $sum: '$devices' } } },
      { $project: { _id: 0, eligibleUsers: 1, devices: 1 } },
    ]);
    return { eligibleUsers: counts?.eligibleUsers ?? 0, devices: counts?.devices ?? 0 };
  }

  private summary(message: HydratedDocument<CustomPush>) {
    return { id: message.id, scope: message.scope, scopeId: message.scopeId, senderRole: message.senderRole,
      status: message.status, eligibleUsers: message.eligibleUsers, devices: message.devices,
      attempted: message.claimed, accepted: message.accepted, failed: message.failed, skipped: message.skipped,
      uncertain: message.claimed - message.accepted - message.failed - message.skipped,
      remaining: message.devices - message.claimed, createdAt: message.createdAt, updatedAt: message.updatedAt };
  }

  async status(actor: string, id: string) {
    const actorId = toObjectId(actor);
    const message = await this.messages.findOne({ _id: toObjectId(id), actorId }).exec();
    if (!message) throw new NotFoundException();
    await this.authorize(actorId, message.scope, message.scopeId);
    return this.summary(message);
  }

  async send(actor: string, dto: SendCustomPushDto) {
    const actorId = toObjectId(actor);
    const scopeId = dto.scopeId.toLowerCase();
    const senderRole = await this.authorize(actorId, dto.scope, scopeId);
    const selected = dto.userIds ? [...new Set(dto.userIds.map((id) => toObjectId(id).toString()))].sort() : undefined;
    this.diagnostic('custom-push received', { scope: dto.scope, selectedUsers: selected?.length ?? 0 });
    const destination = dto.scope === 'pool' ? `/#/pools/${scopeId}`
      : dto.destination ?? (dto.scope === 'group' ? `/#/groups/${scopeId}` : '/#/home');
    if (dto.confirm !== true || !dto.title.trim() || !dto.body.trim()) throw new BadRequestException('Confirma el envío y proporciona contenido');
    const requestHash = createHash('sha256').update(JSON.stringify([
      dto.scope, scopeId, dto.title, dto.body, destination, ...(selected ? [selected] : []),
    ])).digest('hex');
    const key = { actorId, idempotencyKey: dto.idempotencyKey.toLowerCase() };
    await this.messages.init();
    let message = await this.messages.findOne(key).exec();
    if (!message) {
      if (selected) await this.validateSelection(actorId, dto.scope, scopeId, selected);
      const devices = await this.subscriptions.aggregate<{
        _id: Types.ObjectId; userId: Types.ObjectId; endpointHash: string; encryptedSubscription: string;
      }>([...await this.eligible(actorId, dto.scope, scopeId, selected), { $sort: { _id: 1 } }, { $limit: 5001 },
        { $project: { _id: 1, userId: 1, endpointHash: 1, encryptedSubscription: 1 } }]);
      if (devices.length > 5000) throw new HttpException('Máximo 5000 dispositivos por envío', 413);
      if (selected && new Set(devices.map((d) => d.userId.toString())).size !== selected.length) {
        throw new ForbiddenException('La selección contiene destinatarios no autorizados o no elegibles');
      }
      const targets: CustomPushTarget[] = devices.map((d) => ({ subscriptionId: d._id, userId: d.userId,
        endpointHash: d.endpointHash, version: createHash('sha256').update(d.encryptedSubscription).digest('hex') }));
      try {
        message = await this.connection.transaction(async (session) => {
          const [created] = await this.messages.create([{ ...key, requestHash, senderRole, scope: dto.scope, scopeId,
            title: dto.title, body: dto.body, destination, targets,
            eligibleUsers: new Set(targets.map((t) => t.userId.toString())).size, devices: targets.length }], { session });
          return created;
        });
      } catch (error: unknown) {
        if (!(error && typeof error === 'object' && 'code' in error && error.code === 11000)) throw error;
        message = await this.messages.findOne(key).exec();
        if (!message) throw error;
      }
    }
    if (message.requestHash !== requestHash) throw new ConflictException('La clave de idempotencia ya se utilizó con otro contenido');
    if (message.senderRole !== senderRole) throw new ForbiddenException('Los permisos del remitente cambiaron');
    if (message.status === 'complete') return this.summary(message);
    if (selected) await this.validateSelection(actorId, dto.scope, scopeId, selected);
    this.diagnostic('custom-push eligible', { eligibleUsers: message.eligibleUsers, devices: message.devices, claimed: message.claimed });
    const owner = randomUUID();
    const locked = await this.messages.findOneAndUpdate({ _id: message._id, $or: [
      { leaseUntil: { $lte: new Date() } }, { leaseUntil: { $exists: false } },
    ] }, { $set: { leaseOwner: owner, leaseUntil: new Date(Date.now() + 90_000), status: 'processing' } }, { new: true }).select('+targets').exec();
    if (!locked) throw new ConflictException('El envío ya se está procesando');
    try {
      // Each target is claimed BEFORE network I/O and never retried (including crashes).
      // ponytail: bounded snapshot (5000 devices); use a durable queue above this volume.
      for (let batch = 0; batch < 5; batch++) {
        const claim = await this.messages.findOneAndUpdate({ _id: locked._id, leaseOwner: owner,
          leaseUntil: { $gt: new Date() }, claimed: { $lt: locked.devices } },
        { $inc: { claimed: 1 } }, { new: false }).exec();
        if (!claim) break;
        const target = locked.targets[claim.claimed];
        this.diagnostic('custom-push attempt', { target: claim.claimed + 1, devices: locked.devices });
        const outcome = await this.push.sendCustomDevice(target, {
          title: `${senderRole === 'admin' ? 'Administración' : 'Owner'} · ${locked.title}`, body: locked.body,
          tag: `custom-${locked.id}`, data: { type: 'custom', url: locked.destination, senderRole,
            scope: locked.scope, scopeId: locked.scopeId, notificationId: locked.id,
            diagnostics: this.config.get<string>('PUSH_DIAGNOSTICS_ENABLED') === 'true' ? 'true' : 'false' },
        }, async () => {
          const currentRole = await this.authorize(actorId, locked.scope, locked.scopeId);
          if (currentRole !== senderRole || !await this.messages.exists({ _id: locked._id, leaseOwner: owner, leaseUntil: { $gt: new Date() } })) return false;
          if (locked.scope === 'group') return Boolean(await this.groupMembers.exists({ groupId: toObjectId(locked.scopeId), userId: target.userId }));
          if (locked.scope === 'pool') return Boolean(await this.poolMembers.exists({ poolId: toObjectId(locked.scopeId), userId: target.userId }));
          return locked.scope === 'global' || target.userId.equals(actorId);
        });
        await this.messages.updateOne({ _id: locked._id }, { $inc: { [outcome]: 1 } });
        this.diagnostic('custom-push provider response', { target: claim.claimed + 1, outcome });
      }
      await this.messages.updateOne({ _id: locked._id, leaseOwner: owner, claimed: locked.devices }, { $set: { status: 'complete' } });
    } finally {
      await this.messages.updateOne({ _id: locked._id, leaseOwner: owner }, { $unset: { leaseOwner: 1, leaseUntil: 1 } });
    }
    const summary = this.summary(await this.messages.findById(locked._id).orFail().exec());
    this.diagnostic('custom-push batch complete', { attempted: summary.attempted, accepted: summary.accepted,
      failed: summary.failed, skipped: summary.skipped, remaining: summary.remaining });
    return summary;
  }
}
