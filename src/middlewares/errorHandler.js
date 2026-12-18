const env = require('../config/env');
const ApiError = require('../utils/ApiError');

/**
 * Centralized error-handling middleware.
 * Must be registered after all routes.
 */
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';
  let errors = err.errors || [];

  // Mongoose bad ObjectId
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    statusCode = 409;
    message = `Duplicate value for ${field}`;
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    errors = Object.values(err.errors || {}).map((e) => e.message);
    message = errors.join(', ') || 'Validation failed';
  }

  // JWT errors (fallback if thrown outside auth middleware)
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid access token.';
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Access token has expired. Please log in again.';
  }

  if (!(err instanceof ApiError) && statusCode === 500 && env.isProduction) {
    message = 'Internal Server Error';
    errors = [];
  }

  if (!env.isProduction) {
    console.error(err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    errors,
    data: null,
    ...(env.isProduction ? {} : { stack: err.stack }),
  });
};

module.exports = errorHandler;
