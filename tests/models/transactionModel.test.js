import mongoose from 'mongoose';
import Transaction from '../../src/models/transactionModel.js';

const userId = new mongoose.Types.ObjectId();
const base = { userId, type: 'expense', amount: 25, category: 'food', date: new Date() };

describe('Transaction model', () => {
  it('creates a valid transaction and exposes id', async () => {
    const tx = await Transaction.create(base);
    const json = tx.toJSON();
    expect(json.amount).toBe(25);
    expect(typeof json.id).toBe('string');
    expect(json._id).toBeUndefined();
  });

  it('rejects a non-positive amount', async () => {
    await expect(Transaction.create({ ...base, amount: 0 })).rejects.toThrow();
    await expect(Transaction.create({ ...base, amount: -5 })).rejects.toThrow();
  });

  it('rejects a type outside the enum', async () => {
    await expect(Transaction.create({ ...base, type: 'refund' })).rejects.toThrow();
  });

  it('requires userId, category and date', async () => {
    await expect(Transaction.create({ type: 'income', amount: 5 })).rejects.toThrow();
  });

  it('trims and lowercases the category', async () => {
    const tx = await Transaction.create({ ...base, category: '  FoOd  ' });
    expect(tx.toJSON().category).toBe('food');
  });
});
