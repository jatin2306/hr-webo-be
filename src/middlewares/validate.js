const { validationResult } = require('express-validator');
const ApiError = require('../utils/ApiError');

/**
 * Runs express-validator checks and returns a consistent 400 response.
 */
const validate = (req, res, next) => {
  const result = validationResult(req);

  if (!result.isEmpty()) {
    const errors = result.array().map((err) => err.msg);
    return next(new ApiError(400, errors[0] || 'Validation failed', errors));
  }

  return next();
};

module.exports = validate;
