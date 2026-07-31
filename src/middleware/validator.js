import AppError from '../utils/AppError.js';

const SOURCES = ['body', 'query', 'params'];

export default function validate(schemas = {}) {
  return function validateRequest(req, res, next) {
    const validated = {};
    const details = [];

    for (const source of SOURCES) {
      const schema = schemas[source];
      if (!schema) continue;

      const result = schema.safeParse(req[source]);
      if (result.success) {
        validated[source] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({
            path: issue.path.join('.') || source,
            message: issue.message,
          });
        }
      }
    }

    if (details.length > 0) {
      return next(AppError.badRequest('Validation failed', details));
    }

    req.validated = validated;
    return next();
  };
}
