import AppError from '../utils/AppError.js';

function normalise(err) {
  if (err instanceof AppError) return err;

  if (err.name === 'ValidationError' && err.errors) {
    const details = Object.entries(err.errors).map(([path, e]) => ({
      path,
      message: e.message,
    }));
    return AppError.badRequest('Validation failed', details);
  }

  if (err.name === 'CastError') {
    return AppError.badRequest(`Invalid value for ${err.path}`);
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return AppError.conflict(`${field} already exists`);
  }

  if (err.type === 'entity.parse.failed') {
    return AppError.badRequest('Malformed JSON in request body');
  }

  return null;
}

export default function errorHandler(err, req, res, next) {
  const known = normalise(err);

  if (!known) {
    console.error('[error]', err);
    return res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong', details: [] },
    });
  }

  return res.status(known.statusCode).json({
    success: false,
    error: { code: known.code, message: known.message, details: known.details },
  });
}
