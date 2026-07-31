import { readFile } from 'node:fs/promises';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import User from '../src/models/userModel.js';
import Transaction from '../src/models/transactionModel.js';
import env from '../src/config/env.js';
import connectDb from '../src/config/db.js';

export async function seedDatabase({ users, transactions }) {
  const idsByEmail = new Map();
  let userCount = 0;

  for (const entry of users) {
    const email = entry.email.toLowerCase();
    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({
        name: entry.name,
        email,
        passwordHash: await bcrypt.hash(entry.password, 10),
      });
      userCount += 1;
    }
    idsByEmail.set(email, user._id);
  }

  let txCount = 0;
  for (const entry of transactions) {
    const userId = idsByEmail.get(entry.email.toLowerCase());
    if (!userId) {
      console.warn(`[seed] no user for ${entry.email}, skipping transaction`);
      continue;
    }

    const doc = {
      userId,
      type: entry.type,
      amount: entry.amount,
      category: entry.category,
      date: new Date(entry.date),
    };

    const existing = await Transaction.findOne(doc);
    if (!existing) {
      await Transaction.create(doc);
      txCount += 1;
    }
  }

  return { users: userCount, transactions: txCount };
}

async function main() {
  await connectDb(env.mongodbUri);
  const users = JSON.parse(await readFile(new URL('../src/data/users.json', import.meta.url)));
  const transactions = JSON.parse(
    await readFile(new URL('../src/data/transactions.json', import.meta.url))
  );
  const counts = await seedDatabase({ users, transactions });
  console.log(`[seed] inserted ${counts.users} users, ${counts.transactions} transactions`);
  await mongoose.disconnect();
}

// Only run when invoked directly, so importing this file in tests is side-effect free.
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  main().catch((err) => {
    console.error('[seed] failed', err);
    process.exit(1);
  });
}
