const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const candidateService = require('../services/candidate.service');

/**
 * @desc    List resumes
 * @route   GET /api/resumes
 */
const listResumes = asyncHandler(async (req, res) => {
  const result = await candidateService.listResumes(req.admin._id, req.query);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Resumes retrieved successfully'));
});

/**
 * @desc    Download resume
 * @route   GET /api/resumes/:id/download
 */
const downloadResume = asyncHandler(async (req, res) => {
  const { resume, downloadUrl, fileBuffer } =
    await candidateService.getResumeDownload(req.admin._id, req.params.id);

  if (fileBuffer) {
    res.setHeader(
      'Content-Type',
      resume.mimeType || 'application/octet-stream'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${resume.originalFilename.replace(/"/g, '')}"`
    );
    return res.status(200).send(fileBuffer);
  }

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        resumeId: resume._id,
        filename: resume.originalFilename,
        downloadUrl,
      },
      'Resume download URL generated'
    )
  );
});

module.exports = {
  listResumes,
  downloadResume,
};
