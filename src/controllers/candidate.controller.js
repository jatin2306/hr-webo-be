const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const candidateService = require('../services/candidate.service');
const {
  reprocessCandidate,
} = require('../services/resumeProcess.service');
const { enqueueResumeScan } = require('../jobs/resumeProcess.queue');

/**
 * @desc    List candidates
 * @route   GET /api/candidates
 */
const listCandidates = asyncHandler(async (req, res) => {
  const result = await candidateService.listCandidates(req.admin._id, req.query);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Candidates retrieved successfully'));
});

/**
 * @desc    Candidate stats
 * @route   GET /api/candidates/stats
 */
const getStats = asyncHandler(async (req, res) => {
  const stats = await candidateService.getCandidateStats(req.admin._id);
  res
    .status(200)
    .json(new ApiResponse(200, stats, 'Candidate stats retrieved successfully'));
});

/**
 * @desc    Recruitment metadata (statuses, rejection reasons)
 * @route   GET /api/candidates/meta
 */
const getMeta = asyncHandler(async (req, res) => {
  const meta = candidateService.getRecruitmentMeta();
  res
    .status(200)
    .json(new ApiResponse(200, meta, 'Candidate recruitment metadata'));
});

/**
 * @desc    Get candidate
 * @route   GET /api/candidates/:id
 */
const getCandidate = asyncHandler(async (req, res) => {
  const candidate = await candidateService.getCandidateById(
    req.admin._id,
    req.params.id
  );
  res
    .status(200)
    .json(new ApiResponse(200, { candidate }, 'Candidate retrieved successfully'));
});

/**
 * @desc    Reprocess candidate resume
 * @route   POST /api/candidates/:id/reprocess
 */
const reprocess = asyncHandler(async (req, res) => {
  const result = await reprocessCandidate(req.params.id, req.admin._id);

  res.status(200).json(
    new ApiResponse(
      200,
      {
        candidate: result.candidate,
        resume: {
          _id: result.resume._id,
          extractionStatus: result.resume.extractionStatus,
          extractionError: result.resume.extractionError,
        },
      },
      'Candidate resume reprocessed'
    )
  );
});

/**
 * @desc    List resumes for candidate
 * @route   GET /api/candidates/:id/resumes
 */
const getResumes = asyncHandler(async (req, res) => {
  const data = await candidateService.getCandidateResumes(
    req.admin._id,
    req.params.id
  );
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Candidate resumes retrieved successfully'));
});

/**
 * @desc    Trigger background scan of candidate emails
 * @route   POST /api/candidates/process
 */
const triggerProcess = asyncHandler(async (req, res) => {
  const queue = await enqueueResumeScan({ adminId: req.admin._id });
  res.status(202).json(
    new ApiResponse(
      202,
      { queue: queue.mode },
      'Candidate resume processing queued'
    )
  );
});

/**
 * @desc    Update candidate (manual corrections)
 * @route   PATCH /api/candidates/:id
 */
const updateCandidate = asyncHandler(async (req, res) => {
  const candidate = await candidateService.updateCandidate(
    req.admin._id,
    req.params.id,
    req.body || {},
    req.admin
  );

  res
    .status(200)
    .json(new ApiResponse(200, { candidate }, 'Candidate updated successfully'));
});

/**
 * @desc    Update candidate recruitment status
 * @route   PATCH /api/candidates/:id/status
 */
const updateStatus = asyncHandler(async (req, res) => {
  const candidate = await candidateService.updateCandidateStatus(
    req.admin._id,
    req.params.id,
    req.body || {},
    req.admin
  );

  res
    .status(200)
    .json(new ApiResponse(200, { candidate }, 'Candidate status updated'));
});

/**
 * @desc    Add interview round
 * @route   POST /api/candidates/:id/interviews
 */
const addInterview = asyncHandler(async (req, res) => {
  const candidate = await candidateService.addInterviewRound(
    req.admin._id,
    req.params.id,
    req.body || {},
    req.admin
  );

  res
    .status(201)
    .json(new ApiResponse(201, { candidate }, 'Interview round added'));
});

/**
 * @desc    Update interview round / feedback
 * @route   PATCH /api/candidates/:id/interviews/:roundId
 */
const updateInterview = asyncHandler(async (req, res) => {
  const candidate = await candidateService.updateInterviewRound(
    req.admin._id,
    req.params.id,
    req.params.roundId,
    req.body || {},
    req.admin
  );

  res
    .status(200)
    .json(new ApiResponse(200, { candidate }, 'Interview round updated'));
});

/**
 * @desc    Update rule-based evaluation
 * @route   PUT /api/candidates/:id/evaluation
 */
const updateEvaluation = asyncHandler(async (req, res) => {
  const candidate = await candidateService.updateCandidateEvaluation(
    req.admin._id,
    req.params.id,
    req.body || {},
    req.admin
  );

  res
    .status(200)
    .json(new ApiResponse(200, { candidate }, 'Candidate evaluation updated'));
});

/**
 * @desc    Reject candidate with reason
 * @route   POST /api/candidates/:id/reject
 */
const rejectCandidate = asyncHandler(async (req, res) => {
  const candidate = await candidateService.rejectCandidate(
    req.admin._id,
    req.params.id,
    req.body || {},
    req.admin
  );

  res
    .status(200)
    .json(new ApiResponse(200, { candidate }, 'Candidate rejected'));
});

/**
 * @desc    Candidate activity history
 * @route   GET /api/candidates/:id/history
 */
const getHistory = asyncHandler(async (req, res) => {
  const history = await candidateService.getCandidateHistory(
    req.admin._id,
    req.params.id
  );

  res
    .status(200)
    .json(new ApiResponse(200, history, 'Candidate history retrieved'));
});

module.exports = {
  listCandidates,
  getStats,
  getMeta,
  getCandidate,
  reprocess,
  getResumes,
  triggerProcess,
  updateCandidate,
  updateStatus,
  addInterview,
  updateInterview,
  updateEvaluation,
  rejectCandidate,
  getHistory,
};
