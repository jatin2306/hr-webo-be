const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const authService = require('../services/auth.service');

/**
 * @desc    Admin login
 * @route   POST /api/auth/login
 * @access  Public
 */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const result = await authService.login(email, password);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        admin: result.admin,
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
        tokenType: 'Bearer',
      },
      'Login successful'
    )
  );
});

/**
 * @desc    Admin logout (invalidate current token)
 * @route   POST /api/auth/logout
 * @access  Private
 */
const logout = asyncHandler(async (req, res) => {
  await authService.logout(req.token, req.tokenPayload);

  res.status(200).json(new ApiResponse(200, null, 'Logout successful'));
});

/**
 * @desc    Get current authenticated admin
 * @route   GET /api/auth/me
 * @access  Private
 */
const getMe = asyncHandler(async (req, res) => {
  const admin = await authService.getMe(req.admin._id);

  res
    .status(200)
    .json(new ApiResponse(200, { admin }, 'Admin profile retrieved'));
});

module.exports = {
  login,
  logout,
  getMe,
};
