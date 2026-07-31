import { z } from 'zod';

export const createTransactionSchema = z
  .object({
    type: z.enum(['income', 'expense']),
    amount: z.coerce.number().positive('Amount must be greater than zero'),
    category: z.string().trim().toLowerCase().min(1).max(40).optional(),
    description: z.string().trim().max(280).optional(),
    date: z.coerce.date(),
  })
  .refine((value) => Boolean(value.category) || Boolean(value.description), {
    message: 'Provide a category, or a description to derive one from',
    path: ['category'],
  });

export const listTransactionsQuerySchema = z.object({
  type: z.enum(['income', 'expense']).optional(),
  category: z.string().trim().toLowerCase().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const idParamSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Must be a valid id'),
});

export const updateTransactionSchema = z
  .object({
    type: z.enum(['income', 'expense']).optional(),
    amount: z.coerce.number().positive().optional(),
    category: z.string().trim().toLowerCase().min(1).max(40).optional(),
    description: z.string().trim().max(280).optional(),
    date: z.coerce.date().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update',
  });
