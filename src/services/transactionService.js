import Transaction from '../models/transactionModel.js';
import AppError from '../utils/AppError.js';
import { bus, TRANSACTION_CHANGED } from '../utils/eventBus.js';
import { categorize } from '../utils/categorizer.js';

function buildQuery(userId, { type, category, from, to }) {
  const query = { userId };
  if (type) query.type = type;
  if (category) query.category = category;
  if (from || to) {
    query.date = {};
    if (from) query.date.$gte = from;
    if (to) query.date.$lte = to;
  }
  return query;
}

export async function createTransaction(userId, data) {
  const category = data.category || categorize(data.description) || 'uncategorized';
  const tx = await Transaction.create({ ...data, category, userId });
  bus.emit(TRANSACTION_CHANGED, { userId: String(userId), action: 'created' });
  return tx.toJSON();
}

export async function listTransactions(userId, filters) {
  const { page, limit } = filters;
  const query = buildQuery(userId, filters);

  const [items, total] = await Promise.all([
    Transaction.find(query)
      .sort({ date: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Transaction.countDocuments(query),
  ]);

  return { items: items.map((tx) => tx.toJSON()), page, limit, total };
}

export async function getOwned(userId, id) {
  const tx = await Transaction.findOne({ _id: id, userId });
  if (!tx) {
    throw AppError.notFound('Transaction');
  }
  return tx.toJSON();
}

export async function updateTransaction(userId, id, patch) {
  const tx = await Transaction.findOneAndUpdate({ _id: id, userId }, patch, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!tx) {
    throw AppError.notFound('Transaction');
  }
  bus.emit(TRANSACTION_CHANGED, { userId: String(userId), action: 'updated' });
  return tx.toJSON();
}

export async function deleteTransaction(userId, id) {
  const tx = await Transaction.findOneAndDelete({ _id: id, userId });
  if (!tx) {
    throw AppError.notFound('Transaction');
  }
  bus.emit(TRANSACTION_CHANGED, { userId: String(userId), action: 'deleted' });
}

export async function findInRange(userId, from, to) {
  const items = await Transaction.find({
    userId,
    date: { $gte: from, $lte: to },
  }).sort({ date: 1 });
  return items.map((tx) => tx.toJSON());
}

export async function deleteAllForUser(userId) {
  const result = await Transaction.deleteMany({ userId });
  bus.emit(TRANSACTION_CHANGED, { userId: String(userId), action: 'deleted' });
  return result.deletedCount;
}
