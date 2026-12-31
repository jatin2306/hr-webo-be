const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const jobPostingService = require('../services/jobPosting.service');

const listPublicJobs = asyncHandler(async (req, res) => {
  const jobs = await jobPostingService.listPublicJobs();
  res.status(200).json(new ApiResponse(200, { jobs }, 'Open jobs retrieved successfully'));
});

const getPublicJob = asyncHandler(async (req, res) => {
  const job = await jobPostingService.getPublicJobBySlug(req.params.slug);
  res.status(200).json(new ApiResponse(200, { job }, 'Job retrieved successfully'));
});

const listJobs = asyncHandler(async (req, res) => {
  const result = await jobPostingService.listJobs(req.query);
  res.status(200).json(new ApiResponse(200, result, 'Jobs retrieved successfully'));
});

const getStats = asyncHandler(async (req, res) => {
  const stats = await jobPostingService.getJobStats();
  res.status(200).json(new ApiResponse(200, stats, 'Job stats retrieved successfully'));
});

const getJob = asyncHandler(async (req, res) => {
  const job = await jobPostingService.getJobById(req.params.id);
  res.status(200).json(new ApiResponse(200, { job }, 'Job retrieved successfully'));
});

const createJob = asyncHandler(async (req, res) => {
  const job = await jobPostingService.createJob(req.body || {});
  res.status(201).json(new ApiResponse(201, { job }, 'Job created successfully'));
});

const updateJob = asyncHandler(async (req, res) => {
  const job = await jobPostingService.updateJob(req.params.id, req.body || {});
  res.status(200).json(new ApiResponse(200, { job }, 'Job updated successfully'));
});

const updateStatus = asyncHandler(async (req, res) => {
  const job = await jobPostingService.updateJobStatus(req.params.id, req.body?.status);
  res.status(200).json(new ApiResponse(200, { job }, 'Job status updated successfully'));
});

const deleteJob = asyncHandler(async (req, res) => {
  const result = await jobPostingService.deleteJob(req.params.id);
  res.status(200).json(new ApiResponse(200, result, 'Job deleted successfully'));
});

module.exports = {
  listPublicJobs,
  getPublicJob,
  listJobs,
  getStats,
  getJob,
  createJob,
  updateJob,
  updateStatus,
  deleteJob,
};
