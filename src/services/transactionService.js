import Transaction from '../models/transactionModel.js';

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
  const tx = await Transaction.create({ ...data, userId });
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
