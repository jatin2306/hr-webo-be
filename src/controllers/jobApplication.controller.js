const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const jobApplicationService = require('../services/jobApplication.service');

/**
 * @desc    Public website job application
 * @route   POST /api/public/job-applications
 */
const submitApplication = asyncHandler(async (req, res) => {
  const result = await jobApplicationService.submitJobApplication({
    body: req.body || {},
    file: req.file,
  });

  res
    .status(201)
    .json(new ApiResponse(201, result, result.message || 'Application submitted'));
});

module.exports = {
  submitApplication,
};
