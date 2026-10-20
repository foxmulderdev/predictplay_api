import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { isObjectIdOrHexString, Model, Types } from 'mongoose';
import { GroupMember, GroupRole } from '../groups/schemas/group-member.schema.js';
import { PoolMember } from '../pools/schemas/pool-member.schema.js';
import { Pool } from '../pools/schemas/pool.schema.js';
import { PutPaymentAccountDto } from './put-payment-account.dto.js';
import { UserPaymentAccount } from './user-payment-account.schema.js';

@Injectable()
export class PaymentAccountsService {
  constructor(
    @InjectModel(UserPaymentAccount.name) private readonly accounts: Model<UserPaymentAccount>,
    @InjectModel(GroupMember.name) private readonly groupMembers: Model<GroupMember>,
    @InjectModel(PoolMember.name) private readonly poolMembers: Model<PoolMember>,
    @InjectModel(Pool.name) private readonly pools: Model<Pool>,
    private readonly config: ConfigService,
  ) {}

  private async requireOwner(userId: string) {
    const id = new Types.ObjectId(userId);
    if (!await this.groupMembers.exists({ userId: id, role: GroupRole.Owner })) {
      throw new ForbiddenException('Debes ser propietario de un grupo');
    }
    return id;
  }

  async get(userId: string) {
    const id = await this.requireOwner(userId);
    const account = await this.accounts.findOne({ userId: id }).lean().exec();
    return account ? this.masked(account) : null;
  }

  async put(userId: string, dto: PutPaymentAccountDto) {
    const id = await this.requireOwner(userId);
    const weights = [3, 7, 1];
    const sum = [...dto.clabe.slice(0, 17)].reduce((total, digit, index) => total + Number(digit) * weights[index % 3], 0);
    if (!/^[0-9]{18}$/.test(dto.clabe) || (10 - sum % 10) % 10 !== Number(dto.clabe[17])) {
      throw new BadRequestException('CLABE inválida');
    }
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    cipher.setAAD(Buffer.from(id.toHexString()));
    const ciphertext = Buffer.concat([cipher.update(dto.clabe, 'utf8'), cipher.final()]);
    const values = {
      holder: dto.holder, bank: dto.bank, last4: dto.clabe.slice(-4),
      encryptedClabe: Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64'),
    };
    try {
      await this.accounts.updateOne({ userId: id }, { $set: values }, { upsert: true, runValidators: true }).exec();
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new ConflictException('La cuenta cambió simultáneamente; vuelve a intentarlo');
      }
      throw new ServiceUnavailableException('No se pudo guardar la cuenta bancaria');
    }
    return this.masked(values);
  }

  async remove(userId: string) {
    const id = await this.requireOwner(userId);
    await this.accounts.deleteOne({ userId: id }).exec();
  }

  async forPool(userId: string, poolId: string) {
    if (!isObjectIdOrHexString(poolId)) throw new NotFoundException('Quiniela no encontrada');
    const pool = await this.pools.findById(poolId).select('groupId').lean().exec();
    if (!pool) throw new NotFoundException('Quiniela no encontrada');
    const owner = await this.groupMembers.findOne({ groupId: pool.groupId, role: GroupRole.Owner })
      .select('userId').lean().exec();
    if (owner?.userId.toString() !== userId
      && !await this.poolMembers.exists({ poolId: pool._id, userId: new Types.ObjectId(userId) })) {
      throw new ForbiddenException('Debes participar en esta quiniela o ser su propietario');
    }
    if (!owner) return null;
    const account = await this.accounts.findOne({ userId: owner.userId }).select('+encryptedClabe').lean().exec();
    if (!account) return null;
    const key = this.encryptionKey();
    try {
      const data = Buffer.from(account.encryptedClabe, 'base64');
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
      decipher.setAAD(Buffer.from(owner.userId.toHexString()));
      decipher.setAuthTag(data.subarray(12, 28));
      const clabe = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
      return { holder: account.holder, bank: account.bank, clabe, last4: account.last4 };
    } catch {
      throw new ServiceUnavailableException('No se pudo descifrar la cuenta bancaria');
    }
  }

  private masked(account: Pick<UserPaymentAccount, 'holder' | 'bank' | 'last4'>) {
    return { holder: account.holder, bank: account.bank, clabe: '*'.repeat(14) + account.last4, last4: account.last4 };
  }

  private encryptionKey() {
    const value = this.config.get<string>('PAYMENT_ACCOUNT_ENCRYPTION_KEY') ?? '';
    const key = Buffer.from(value, 'base64');
    if (key.length !== 32 || key.toString('base64') !== value) {
      throw new ServiceUnavailableException('El cifrado de cuentas bancarias no está configurado');
    }
    return key;
  }
}
