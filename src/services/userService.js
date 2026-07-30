import bcrypt from 'bcrypt';
import User from '../models/userModel.js';
import { signToken } from '../utils/token.js';
import AppError from '../utils/AppError.js';

const SALT_ROUNDS = 10;

export async function registerUser({ name, email, password }) {
  const existing = await User.findOne({ email });
  if (existing) {
    throw AppError.conflict('Email already registered');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await User.create({ name, email, passwordHash });

  return { user: user.toJSON(), token: signToken(user.id) };
}
