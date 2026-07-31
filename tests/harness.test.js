import mongoose from 'mongoose';

const Widget = mongoose.model('Widget', new mongoose.Schema({ name: String }));

describe('test harness', () => {
  it('is connected to a database', () => {
    expect(mongoose.connection.readyState).toBe(1);
  });

  it('starts each test with an empty collection', async () => {
    expect(await Widget.countDocuments()).toBe(0);
    await Widget.create({ name: 'first' });
    expect(await Widget.countDocuments()).toBe(1);
  });

  it('was cleaned between tests', async () => {
    expect(await Widget.countDocuments()).toBe(0);
  });
});
