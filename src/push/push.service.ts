import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createCipheriv, createDecipheriv, createECDH, createHash, ECDH, randomBytes } from 'node:crypto';
import { Pool, PoolStatus } from '../pools/schemas/pool.schema.js';
import { PoolMember } from '../pools/schemas/pool-member.schema.js';
import { PoolRound } from '../pools/schemas/pool-round.schema.js';
import { Match, MatchStatus } from '../matches/schemas/match.schema.js';
import { Prediction } from '../predictions/schemas/prediction.schema.js';
import { Round, RoundStatus } from '../rounds/schemas/round.schema.js';
import { RegisterPushSubscriptionDto } from './dto/push-subscription.dto.js';
import { PushSubscription } from './schemas/push-subscription.schema.js';
import { PushDelivery } from './schemas/push-delivery.schema.js';
import { GroupMember, GroupRole } from '../groups/schemas/group-member.schema.js';
import { UserRole } from '../users/user-role.enum.js';
import { User } from '../users/schemas/user.schema.js';

type SubscriptionData = { endpoint: string; keys: { p256dh: string; auth: string } };
const DAY_MS = 24 * 60 * 60 * 1000;
export const PUSH_PLATFORMS = ['android', 'desktop', 'ios'];

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly config: ConfigService,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(PushSubscription.name) private readonly subscriptions: Model<PushSubscription>,
    @InjectModel(PushDelivery.name) private readonly deliveries: Model<PushDelivery>,
    @InjectModel(Pool.name) private readonly pools: Model<Pool>,
    @InjectModel(PoolMember.name) private readonly members: Model<PoolMember>,
    @InjectModel(PoolRound.name) private readonly poolRounds: Model<PoolRound>,
    @InjectModel(Match.name) private readonly matches: Model<Match>,
    @InjectModel(Prediction.name) private readonly predictions: Model<Prediction>,
    @InjectModel(Round.name) private readonly rounds: Model<Round>,
    @InjectModel(GroupMember.name) private readonly groupMembers: Model<GroupMember>,
  ) {}

  async getPreference(userId: string) {
    const user = await this.users.findById(userId).select('pushNotificationsEnabled').exec();
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return { pushNotificationsEnabled: user.pushNotificationsEnabled === true };
  }

  async updatePreference(userId: string, pushNotificationsEnabled: boolean) {
    const user = await this.users.findByIdAndUpdate(userId, { $set: { pushNotificationsEnabled } }, {
      new: true, runValidators: true,
    }).select('pushNotificationsEnabled').exec();
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return { pushNotificationsEnabled: user.pushNotificationsEnabled === true };
  }

  private async isEnabled(userId: Types.ObjectId) {
    return Boolean(await this.users.exists({ _id: userId, pushNotificationsEnabled: true }));
  }

  async register(userId: string, dto: RegisterPushSubscriptionDto) {
    const endpoint = this.validEndpoint(dto.endpoint);
    try {
      const publicKey = Buffer.from(dto.keys.p256dh, 'base64url');
      if (publicKey.length !== 65 || publicKey[0] !== 4 || Buffer.from(dto.keys.auth, 'base64url').length !== 16) {
        throw new Error('Invalid keys');
      }
      ECDH.convertKey(publicKey, 'prime256v1');
    } catch {
      throw new BadRequestException('Claves de suscripción inválidas');
    }
    const endpointHash = this.hashEndpoint(endpoint);
    const filter = { userId: new Types.ObjectId(userId), endpointHash };
    const encryptedSubscription = this.encrypt(
      { endpoint, keys: { p256dh: dto.keys.p256dh, auth: dto.keys.auth } },
      `${userId}:${endpointHash}`,
    );
    await this.subscriptions.init();
    try {
      await this.subscriptions.updateOne(filter, { $set: {
        encryptedSubscription, ...(dto.platform !== undefined ? { platform: dto.platform } : {}),
      } }, {
        upsert: true, runValidators: true,
      }).exec();
    } catch (error: unknown) {
      if (!this.isDuplicate(error)) throw error;
      const existing = await this.subscriptions.findOne({ endpointHash }).select('+encryptedSubscription').exec();
      if (!existing) throw new ConflictException('Vuelve a registrar la suscripción');
      if (!existing.userId.equals(filter.userId)) {
        // Require possession of both existing browser keys, not merely knowledge of the endpoint.
        const previous = this.decrypt(existing.encryptedSubscription, `${existing.userId.toString()}:${endpointHash}`);
        if (!Buffer.from(previous.keys.auth, 'base64url').equals(Buffer.from(dto.keys.auth, 'base64url')) ||
          !Buffer.from(previous.keys.p256dh, 'base64url').equals(Buffer.from(dto.keys.p256dh, 'base64url'))) {
          throw new ConflictException('La suscripción ya está registrada');
        }
      }
      const result = await this.subscriptions.updateOne({
        _id: existing._id, userId: existing.userId, encryptedSubscription: existing.encryptedSubscription,
      }, { $set: { userId: filter.userId, encryptedSubscription, platform: dto.platform ?? existing.platform } }, {
        runValidators: true,
      }).exec();
      if (!result.matchedCount) throw new ConflictException('La suscripción ya está registrada');
    }
    return { registered: true };
  }

  async remove(userId: string, endpoint: string) {
    await this.subscriptions.deleteOne({
      userId: new Types.ObjectId(userId),
      endpointHash: this.hashEndpoint(this.validEndpoint(endpoint)),
    }).exec();
  }

  async sendPendingReminders() {
    // Loaded only for scheduled sends; dependency installation is documented in README.md.
    const { default: webPush } = await import('web-push');
    const vapidDetails = {
      subject: this.config.get<string>('VAPID_SUBJECT') ?? '',
      publicKey: this.config.get<string>('VAPID_PUBLIC_KEY') ?? '',
      privateKey: this.config.get<string>('VAPID_PRIVATE_KEY') ?? '',
    };
    try {
      webPush.getVapidHeaders('https://fcm.googleapis.com', vapidDetails.subject,
        vapidDetails.publicKey, vapidDetails.privateKey, 'aes128gcm');
      this.encryptionKey();
    } catch {
      throw new ServiceUnavailableException('La configuración Web Push no es válida');
    }
    await Promise.all([this.subscriptions.init(), this.deliveries.init()]);
    // Fixed UTC windows make concurrent schedulers agree on the same deduplication key.
    const windowStart = new Date(Math.floor(Date.now() / DAY_MS) * DAY_MS);
    const summary = { attempted: 0, accepted: 0, failed: 0, expired: 0, skipped: 0 };
    const users = this.subscriptions.aggregate<{ _id: Types.ObjectId }>([
      { $match: { platform: { $in: PUSH_PLATFORMS } } },
      { $group: { _id: '$userId' } },
    ]).cursor();
    try {
      for await (const { _id: userId } of users) {
        if (!await this.isEnabled(userId)) continue;
        const memberships = this.members.find({ userId }).select('poolId').cursor();
        try {
          for await (const membership of memberships) {
            const poolId = membership.poolId;
            const rounds = this.poolRounds.find({ poolId }).select('roundId').cursor();
            try {
              for await (const { roundId } of rounds) {
                if (!await this.pending(userId, poolId, roundId)) continue;
                const delivery = await this.deliveryFor({ userId, poolId, roundId, windowStart });
                const devices = this.subscriptions.find({ userId, platform: { $in: PUSH_PLATFORMS } }).select('+encryptedSubscription').cursor();
                try {
                  for await (const device of devices) {
                    const claimed = await this.deliveries.updateOne({
                      _id: delivery._id,
                      attemptedEndpoints: { $ne: device.endpointHash },
                    }, { $addToSet: { attemptedEndpoints: device.endpointHash } }).exec();
                    if (!claimed.modifiedCount) continue;
                    summary.attempted++;
                    let outcome: 'accepted' | 'failed' | 'skipped' = 'failed';
                    try {
                      const subscription = this.decrypt(device.encryptedSubscription,
                        `${userId.toString()}:${device.endpointHash}`);
                      this.validEndpoint(subscription.endpoint);
                      const current = await this.subscriptions.exists({
                        _id: device._id, userId, encryptedSubscription: device.encryptedSubscription, platform: { $in: PUSH_PLATFORMS },
                      });
                      // Recheck participation, enabled round, pool status and predictions immediately before each send.
                      const pending = current ? await this.pending(userId, poolId, roundId) : null;
                      const ttl = pending ? Math.min(3600, Math.floor((pending.kickoffAt.getTime() - Date.now()) / 1000)) : 0;
                      if (!pending || ttl <= 0 || !await this.isEnabled(userId) || !await this.subscriptions.exists({
                        _id: device._id, userId, encryptedSubscription: device.encryptedSubscription,
                      })) {
                        outcome = 'skipped';
                      } else {
                        await webPush.sendNotification(subscription, JSON.stringify({
                          title: 'Pronósticos pendientes',
                          body: 'Tienes partidos pendientes de pronosticar en una quiniela.',
                          tag: `pending-${poolId.toString()}-${roundId.toString()}-${windowStart.getTime()}`,
                          data: { poolId: poolId.toString(), roundId: roundId.toString() },
                        }), { vapidDetails, TTL: ttl, timeout: 5000 });
                        outcome = 'accepted';
                      }
                    } catch (error: unknown) {
                      // Never log provider errors: they may contain endpoints, keys or request headers.
                      const status = error && typeof error === 'object' && 'statusCode' in error ? error.statusCode : undefined;
                      if (status === 404 || status === 410) {
                        await this.subscriptions.deleteOne({
                          _id: device._id, userId, encryptedSubscription: device.encryptedSubscription,
                        }).exec();
                        summary.expired++;
                      }
                    }
                    summary[outcome]++;
                    await this.deliveries.updateOne({ _id: delivery._id }, { $inc: { [outcome]: 1 } }).exec();
                  }
                } finally {
                  await devices.close();
                }
              }
            } finally {
              await rounds.close();
            }
          }
        } finally {
          await memberships.close();
        }
      }
    } finally {
      await users.close();
    }
    return summary;
  }

  private async authorizedPool(actor: { id: string; role: UserRole }, poolId: string) {
    if (!/^[a-f\d]{24}$/i.test(poolId)) throw new BadRequestException('Quiniela inválida');
    const pool = await this.pools.findById(poolId).select('groupId').exec();
    if (!pool) throw new NotFoundException('Quiniela no encontrada');
    if (actor.role !== UserRole.Admin && !await this.groupMembers.exists({
      groupId: pool.groupId, userId: new Types.ObjectId(actor.id), role: GroupRole.Owner,
    })) throw new ForbiddenException('Solo admin o propietario del grupo');
    return pool;
  }

  async pushParticipants(actor: { id: string; role: UserRole }, poolId: string) {
    const pool = await this.authorizedPool(actor, poolId);
    const poolUsers = await this.members.distinct('userId', { poolId: pool._id });
    const groupUsers = await this.groupMembers.distinct('userId', { groupId: pool.groupId, userId: { $in: poolUsers } });
    const users = await this.subscriptions.distinct('userId', { userId: { $in: groupUsers }, platform: { $in: PUSH_PLATFORMS } });
    const enabled = await this.users.find({ _id: { $in: users }, pushNotificationsEnabled: true }).select('_id').lean().exec();
    return { userIds: enabled.map(user => user._id.toString()) };
  }

  async groupMemberPushState(groupId: string, userIds: Types.ObjectId[]) {
    const enabled = await this.users.find({ _id: { $in: userIds }, pushNotificationsEnabled: true }).select('_id').lean().exec();
    const subscribed: Types.ObjectId[] = await this.subscriptions.distinct('userId', {
      userId: { $in: enabled.map(user => user._id) }, platform: { $in: PUSH_PLATFORMS },
    });
    const pools = await this.pools.find({ groupId: new Types.ObjectId(groupId) }).select('_id').lean().exec();
    const poolIds: Types.ObjectId[] = pools.map(pool => pool._id);
    const participants = await this.members.find({ poolId: { $in: poolIds }, userId: { $in: subscribed } })
      .select('userId poolId').sort({ poolId: 1 }).lean().exec();
    const poolByUser = new Map<string, string>();
    for (const participant of participants) {
      if (!poolByUser.has(participant.userId.toString())) poolByUser.set(participant.userId.toString(), participant.poolId.toString());
    }
    return new Map(subscribed.map(userId => [userId.toString(), {
      hasActivePushSubscription: true, pushPoolId: poolByUser.get(userId.toString()) ?? null,
    }]));
  }

  async sendTest(actor: { id: string; role: UserRole }, poolId: string, targetId: string) {
    const pool = await this.authorizedPool(actor, poolId);
    if (!/^[a-f\d]{24}$/i.test(targetId)) throw new BadRequestException('Participante inválido');
    const userId = new Types.ObjectId(targetId);
    if (!await this.members.exists({ poolId: pool._id, userId })
      || !await this.groupMembers.exists({ groupId: pool.groupId, userId })) throw new NotFoundException('Participante no encontrado');
    const devices = await this.subscriptions.find({ userId, platform: { $in: PUSH_PLATFORMS } }).select('+encryptedSubscription').exec();
    if (!devices.length || !await this.isEnabled(userId)) throw new NotFoundException('El participante no tiene notificaciones activas');
    const { default: webPush } = await import('web-push');
    const vapidDetails = {
      subject: this.config.get<string>('VAPID_SUBJECT') ?? '',
      publicKey: this.config.get<string>('VAPID_PUBLIC_KEY') ?? '',
      privateKey: this.config.get<string>('VAPID_PRIVATE_KEY') ?? '',
    };
    try {
      webPush.getVapidHeaders('https://fcm.googleapis.com', vapidDetails.subject, vapidDetails.publicKey, vapidDetails.privateKey, 'aes128gcm');
    } catch (error: unknown) {
      const missing = !vapidDetails.subject ? 'VAPID_SUBJECT'
        : !vapidDetails.publicKey ? 'VAPID_PUBLIC_KEY'
        : !vapidDetails.privateKey ? 'VAPID_PRIVATE_KEY' : null;
      this.logTestFailure(missing ? `config.${missing}` : 'vapid.getVapidHeaders', error);
      this.logVapidDiagnostics(vapidDetails);
      throw new ServiceUnavailableException('La configuración Web Push no es válida');
    }
    try {
      this.encryptionKey();
    } catch (error: unknown) {
      const value = this.config.get<string>('PUSH_SUBSCRIPTION_ENCRYPTION_KEY');
      this.logTestFailure(value ? 'encryptionKey.decode' : 'config.PUSH_SUBSCRIPTION_ENCRYPTION_KEY', error);
      throw new ServiceUnavailableException('La configuración Web Push no es válida');
    }
    const now = new Date();
    let attempted = 0;
    let accepted = 0;
    for (const device of devices) {
      const filter = { _id: device._id, userId, encryptedSubscription: device.encryptedSubscription, platform: { $in: PUSH_PLATFORMS } };
      attempted++;
      let operation = 'subscription.decrypt';
      try {
        const subscription = this.decrypt(device.encryptedSubscription, `${userId.toString()}:${device.endpointHash}`);
        operation = 'subscription.validateEndpoint';
        this.validEndpoint(subscription.endpoint);
        operation = 'subscription.exists';
        if (!await this.isEnabled(userId) || !await this.subscriptions.exists(filter)) continue;
        operation = 'webPush.sendNotification';
        await webPush.sendNotification(subscription, JSON.stringify({
          title: 'PredictPlay', body: 'Esta es una notificación de prueba.',
          tag: `test-${poolId}-${now.getTime()}`, data: { type: 'test', poolId },
        }), { vapidDetails, TTL: 60, timeout: 5000 });
        accepted++;
      } catch (error: unknown) {
        this.logTestFailure(operation, error);
        const status = error && typeof error === 'object' && 'statusCode' in error ? error.statusCode : undefined;
        if (status === 404 || status === 410) await this.subscriptions.deleteOne(filter).exec();
      }
    }
    if (!accepted) throw new ServiceUnavailableException('No se pudo enviar la notificación');
    return { accepted, attempted };
  }

  async sendCustomDevice(target: {
    subscriptionId: Types.ObjectId; userId: Types.ObjectId; endpointHash: string; version: string;
  }, payload: { title: string; body: string; tag: string; data: Record<string, string> },
  stillAuthorized: () => Promise<boolean>): Promise<'accepted' | 'failed' | 'skipped'> {
    const device = await this.subscriptions.findOne({ _id: target.subscriptionId, userId: target.userId,
      endpointHash: target.endpointHash, platform: { $in: PUSH_PLATFORMS } }).select('+encryptedSubscription').exec();
    if (!device || createHash('sha256').update(device.encryptedSubscription).digest('hex') !== target.version) return 'skipped';
    const filter = { _id: device._id, userId: target.userId, encryptedSubscription: device.encryptedSubscription };
    try {
      const subscription = this.decrypt(device.encryptedSubscription, `${target.userId}:${device.endpointHash}`);
      this.validEndpoint(subscription.endpoint);
      const { default: webPush } = await import('web-push');
      const vapidDetails = {
        subject: this.config.get<string>('VAPID_SUBJECT') ?? '',
        publicKey: this.config.get<string>('VAPID_PUBLIC_KEY') ?? '',
        privateKey: this.config.get<string>('VAPID_PRIVATE_KEY') ?? '',
      };
      if (!await stillAuthorized() || !await this.isEnabled(target.userId) || !await this.subscriptions.exists(filter)) return 'skipped';
      await webPush.sendNotification(subscription, JSON.stringify(payload), { vapidDetails, TTL: 60, timeout: 5000 });
      return 'accepted';
    } catch (error: unknown) {
      const status = error && typeof error === 'object' && 'statusCode' in error ? error.statusCode : undefined;
      if (status === 404 || status === 410) await this.subscriptions.deleteOne(filter).exec();
      if (this.config.get<string>('PUSH_DIAGNOSTICS_ENABLED') === 'true') {
        this.logger.warn(`custom-push send failed status=${typeof status === 'number' ? status : 'unknown'} reason=${this.pushFailureReason(status)}`);
      }
      return 'failed';
    }
  }

  private pushFailureReason(status: unknown): string {
    if (status === 404 || status === 410) return 'subscription-expired';
    if (status === 400 || status === 413) return 'provider-request-rejected';
    if (status === 401 || status === 403) return 'provider-auth-rejected';
    if (status === 429) return 'provider-throttled';
    if (typeof status === 'number' && status >= 500) return 'provider-unavailable';
    return 'transport-or-unknown';
  }

  private logVapidDiagnostics({ subject, publicKey, privateKey }: {
    subject: string; publicKey: string; privateKey: string;
  }) {
    const checks = { subjectPresent: !!subject, subjectValid: false,
      vapidPublicKeyValid: false, vapidPrivateKeyValid: false, vapidKeyPairMatches: false };
    try {
      const url = new URL(subject);
      checks.subjectValid = url.protocol === 'https:' ||
        (url.protocol === 'mailto:' && /^mailto:[^\s@?]+@[^\s@?]+$/.test(subject));
    } catch { /* Report only boolean diagnostics. */ }
    const publicBytes = Buffer.from(publicKey, 'base64url');
    const privateBytes = Buffer.from(privateKey, 'base64url');
    try {
      checks.vapidPublicKeyValid = /^[A-Za-z0-9_-]+$/.test(publicKey) &&
        publicBytes.length === 65 && publicBytes[0] === 4 &&
        ECDH.convertKey(publicBytes, 'prime256v1').length === 65;
    } catch { /* Invalid curve point. */ }
    try {
      const curve = createECDH('prime256v1');
      curve.setPrivateKey(privateBytes);
      checks.vapidPrivateKeyValid = /^[A-Za-z0-9_-]+$/.test(privateKey) && privateBytes.length === 32;
      checks.vapidKeyPairMatches = checks.vapidPublicKeyValid && checks.vapidPrivateKeyValid &&
        curve.getPublicKey().equals(publicBytes);
    } catch { /* Invalid private scalar. */ }
    this.logger.error(`push-test vapid-diagnostics ${JSON.stringify(checks)}`);
  }

  private logTestFailure(operation: string, error: unknown) {
    // Only fixed labels: provider messages, stacks and error names can contain secrets.
    const type = error instanceof ServiceUnavailableException ? 'ServiceUnavailableException'
      : error instanceof BadRequestException ? 'BadRequestException'
      : error instanceof TypeError ? 'TypeError'
      : error instanceof RangeError ? 'RangeError'
      : error instanceof SyntaxError ? 'SyntaxError'
      : error instanceof Error ? 'Error' : 'UnknownError';
    let reason = 'unclassified';
    if (operation === 'vapid.getVapidHeaders' && error instanceof Error) {
      // Match known library messages internally; never print their contents.
      const categories = [
        ['Vapid subject is not a valid URL.', 'subject.invalid_url'],
        ['Vapid subject is not an https: or mailto: URL.', 'subject.invalid_scheme'],
        ['Vapid public key must be a URL safe Base 64', 'public_key.invalid_base64url'],
        ['Vapid public key should be 65 bytes long', 'public_key.invalid_length'],
        ['Vapid private key must be a URL safe Base 64', 'private_key.invalid_base64url'],
        ['Vapid private key should be 32 bytes long', 'private_key.invalid_length'],
        ['Unsupported encoding type specified.', 'encoding.unsupported'],
      ];
      reason = categories.find(([prefix]) => error.message.startsWith(prefix))?.[1] ?? reason;
      const cryptoCodes = ['ERR_OSSL_UNSUPPORTED', 'ERR_OSSL_EVP_UNSUPPORTED',
        'ERR_OSSL_ASN1_TOO_LONG', 'ERR_OSSL_ASN1_HEADER_TOO_LONG',
        'ERR_OSSL_ASN1_NESTED_ASN1_ERROR', 'ERR_CRYPTO_INVALID_KEYTYPE',
        'ERR_CRYPTO_INVALID_KEY_OBJECT_TYPE', 'ERR_CRYPTO_OPERATION_FAILED'];
      if ('code' in error) {
        const code = cryptoCodes.find(allowed => allowed === error.code);
        if (code) reason = `signing.${code}`;
      }
    }
    this.logger.error(`push-test operation=${operation} type=${type} reason=${reason}`);
  }

  private async pending(userId: Types.ObjectId, poolId: Types.ObjectId, roundId: Types.ObjectId) {
    const pool = await this.pools.findOne({ _id: poolId, status: PoolStatus.Active }).select('seasonId').exec();
    if (!pool || !await this.members.exists({ userId, poolId }) || !await this.poolRounds.exists({ poolId, roundId })) {
      return null;
    }
    const round = await this.rounds.findOne({
      _id: roundId, seasonId: pool.seasonId, status: RoundStatus.Scheduled,
    }).select('startDate').lean().exec();
    const now = new Date();
    if (!round || (round.startDate && round.startDate <= now) || await this.matches.exists({
      roundId, seasonId: pool.seasonId, status: { $ne: MatchStatus.Cancelled },
      $or: [{ kickoffAt: { $lte: now } }, { status: { $in: [MatchStatus.InProgress, MatchStatus.Finished] } }],
    })) return null;
    const matches = await this.matches.find({
      roundId, seasonId: pool.seasonId, kickoffAt: { $gt: now },
      // Do not remind about matches already underway, even if their kickoff data is inconsistent.
      status: { $in: [MatchStatus.Scheduled, MatchStatus.Postponed] },
    }).select('_id kickoffAt').sort({ kickoffAt: 1 }).lean().exec();
    if (!matches.length) return null;
    const predictions = await this.predictions.find({
      userId, poolId, matchId: { $in: matches.map((match) => match._id) },
    }).select('matchId').lean().exec();
    const predicted = new Set(predictions.map((prediction) => prediction.matchId.toString()));
    if (!matches.some((match) => !predicted.has(match._id.toString()))) return null;
    // Expire the notification when the round starts, even if its first match is already predicted.
    const kickoffAt = new Date(Math.min(matches[0].kickoffAt.getTime(), round.startDate?.getTime() ?? Infinity));
    return kickoffAt.getTime() > Date.now() ? { kickoffAt } : null;
  }

  private async deliveryFor(filter: { userId: Types.ObjectId; poolId: Types.ObjectId; roundId: Types.ObjectId; windowStart: Date }) {
    try {
      const delivery = await this.deliveries.findOneAndUpdate(filter, { $setOnInsert: filter }, {
        upsert: true, returnDocument: 'after',
      }).exec();
      if (!delivery) throw new ServiceUnavailableException('No se pudo reservar el recordatorio');
      return delivery;
    } catch (error: unknown) {
      if (!this.isDuplicate(error)) throw error;
      const delivery = await this.deliveries.findOne(filter).exec();
      if (!delivery) throw error;
      return delivery;
    }
  }

  private validEndpoint(endpoint: string) {
    const url = new URL(endpoint);
    // Restrict outbound requests to browser push providers, never arbitrary client-controlled hosts.
    const allowed = url.hostname === 'fcm.googleapis.com' ||
      (url.hostname === 'jmt17.google.com' && url.pathname.startsWith('/fcm/')) ||
      url.hostname === 'updates.push.services.mozilla.com' ||
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/.test(url.hostname);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || !allowed) {
      throw new BadRequestException('Endpoint de proveedor Web Push no permitido');
    }
    return url.href;
  }

  private hashEndpoint(endpoint: string) {
    return createHash('sha256').update(endpoint).digest('hex');
  }

  private encryptionKey() {
    const value = this.config.get<string>('PUSH_SUBSCRIPTION_ENCRYPTION_KEY') ?? '';
    const key = Buffer.from(value, 'base64');
    if (key.length !== 32) throw new ServiceUnavailableException('El cifrado push no está configurado');
    return key;
  }

  private encrypt(subscription: SubscriptionData, associatedData: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    cipher.setAAD(Buffer.from(associatedData));
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(subscription), 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
  }

  private decrypt(value: string, associatedData: string): SubscriptionData {
    const data = Buffer.from(value, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), data.subarray(0, 12));
    decipher.setAAD(Buffer.from(associatedData));
    decipher.setAuthTag(data.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')) as SubscriptionData;
  }

  private isDuplicate(error: unknown) {
    return error instanceof Error && 'code' in error && error.code === 11000;
  }
}
