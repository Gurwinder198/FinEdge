import User from '../../src/models/userModel.js';

describe('User model', () => {
  it('lowercases and trims the email', async () => {
    const user = await User.create({
      name: 'Ada',
      email: '  ADA@Example.COM ',
      passwordHash: 'hash',
    });
    expect(user.email).toBe('ada@example.com');
  });

  it('rejects a duplicate email', async () => {
    await User.create({ name: 'Ada', email: 'a@b.com', passwordHash: 'h' });
    await User.init();
    await expect(
      User.create({ name: 'Bob', email: 'a@b.com', passwordHash: 'h' })
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('never serialises passwordHash and exposes id', async () => {
    const user = await User.create({ name: 'Ada', email: 'a@b.com', passwordHash: 'h' });
    const json = user.toJSON();
    expect(json.passwordHash).toBeUndefined();
    expect(json._id).toBeUndefined();
    expect(json.__v).toBeUndefined();
    expect(typeof json.id).toBe('string');
  });

  it('excludes passwordHash from queries unless explicitly selected', async () => {
    await User.create({ name: 'Ada', email: 'a@b.com', passwordHash: 'secret' });
    const plain = await User.findOne({ email: 'a@b.com' });
    const withHash = await User.findOne({ email: 'a@b.com' }).select('+passwordHash');
    expect(plain.passwordHash).toBeUndefined();
    expect(withHash.passwordHash).toBe('secret');
  });
});
