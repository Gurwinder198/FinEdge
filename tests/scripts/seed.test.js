import { seedDatabase } from '../../scripts/seed.js';
import User from '../../src/models/userModel.js';
import Transaction from '../../src/models/transactionModel.js';

const users = [{ name: 'Ada', email: 'ada@example.com', password: 'sup3rsecret' }];
const transactions = [
  { email: 'ada@example.com', type: 'expense', amount: 10, category: 'food', date: '2026-03-01' },
];

describe('seedDatabase', () => {
  it('inserts users with hashed passwords and links transactions by email', async () => {
    const counts = await seedDatabase({ users, transactions });
    expect(counts).toEqual({ users: 1, transactions: 1 });

    const user = await User.findOne({ email: 'ada@example.com' }).select('+passwordHash');
    expect(user.passwordHash.startsWith('$2')).toBe(true);

    const tx = await Transaction.findOne({});
    expect(String(tx.userId)).toBe(String(user._id));
  });

  it('is idempotent — running twice does not duplicate', async () => {
    await seedDatabase({ users, transactions });
    await seedDatabase({ users, transactions });
    expect(await User.countDocuments()).toBe(1);
    expect(await Transaction.countDocuments()).toBe(1);
  });

  it('skips a transaction whose email matches no user', async () => {
    const counts = await seedDatabase({
      users,
      transactions: [{ ...transactions[0], email: 'ghost@example.com' }],
    });
    expect(counts.transactions).toBe(0);
  });
});
