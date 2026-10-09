import { model } from 'mongoose';
import { toPublicUser, User, UserSchema } from './user.schema.js';

describe('toPublicUser', () => {
  it('only exposes public fields even when the document contains a password hash', () => {
    const UserModel = model<User>('PublicUserTest', UserSchema);
    const now = new Date();
    const user = new UserModel({
      name: 'Jorge',
      email: 'jorge@example.com',
      passwordHash: 'private-hash',
      createdAt: now,
      updatedAt: now,
    });

    expect(toPublicUser(user)).toEqual({
      id: user._id.toString(),
      name: 'Jorge',
      email: 'jorge@example.com',
      createdAt: now,
      updatedAt: now,
    });
    expect(UserSchema.path('passwordHash').options.select).toBe(false);
  });
});
