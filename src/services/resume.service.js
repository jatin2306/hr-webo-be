const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Resume = require('../models/Resume');
const Candidate = require('../models/Candidate');
const ApiError = require('../utils/ApiError');

/**
 * List resumes with optional filters.
 */
const listResumes = async (adminId, query = {}) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { connectedBy: adminId };

  if (query.candidateId) {
    if (!mongoose.Types.ObjectId.isValid(query.candidateId)) {
      throw new ApiError(400, 'Invalid candidateId');
    }
    filter.candidate = query.candidateId;
  }

  if (query.extractionStatus) {
    filter.extractionStatus = query.extractionStatus;
  }

  if (query.search) {
    filter.filename = { $regex: String(query.search).trim(), $options: 'i' };
  }

  const [resumes, total] = await Promise.all([
    Resume.find(filter)
      .sort({ uploadedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('candidate', 'name email currentDesignation extractionStatus reviewStatus')
      .lean(),
    Resume.countDocuments(filter),
  ]);

  return {
    resumes,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
      hasNextPage: page * limit < total,
      hasPrevPage: page > 1,
    },
  };
};

/**
 * Get a resume owned by the admin.
 */
const getResumeById = async (adminId, resumeId) => {
  if (!mongoose.Types.ObjectId.isValid(resumeId)) {
    throw new ApiError(400, 'Invalid resume ID');
  }

  const resume = await Resume.findOne({
    _id: resumeId,
    connectedBy: adminId,
  })
    .populate('candidate', 'name email')
    .lean();

  if (!resume) {
    throw new ApiError(404, 'Resume not found');
  }

  return resume;
};

/**
 * Resolve a downloadable resume for streaming / redirect.
 */
const getResumeDownload = async (adminId, resumeId) => {
  const resume = await getResumeById(adminId, resumeId);

  if (!resume.storageUrl && !resume.storageKey) {
    throw new ApiError(404, 'Resume file is not available for download');
  }

  if (resume.storageProvider === 'local' && resume.storageKey) {
    const absPath = path.resolve(process.cwd(), resume.storageKey);
    try {
      await fs.promises.access(absPath, fs.constants.R_OK);
    } catch {
      throw new ApiError(404, 'Resume file is missing from storage');
    }

    return {
      resume,
      mode: 'file',
      filePath: absPath,
    };
  }

  if (resume.storageProvider === 'gridfs' && resume.storageKey) {
    const { readStoredFile } = require('../utils/storage');
    try {
      const fileBuffer = await readStoredFile({
        storageKey: resume.storageKey,
        storageProvider: resume.storageProvider,
      });
      return {
        resume,
        mode: 'buffer',
        fileBuffer,
      };
    } catch {
      throw new ApiError(404, 'Resume file is missing from storage');
    }
  }

  if (resume.storageUrl && /^https?:\/\//i.test(resume.storageUrl)) {
    return {
      resume,
      mode: 'redirect',
      url: resume.storageUrl,
    };
  }

  throw new ApiError(404, 'Resume file is not available for download');
};

/**
 * Ensure candidate.hasResume stays in sync (utility for future ingestion).
 */
const syncCandidateResumeFlag = async (candidateId) => {
  const count = await Resume.countDocuments({ candidate: candidateId });
  await Candidate.findByIdAndUpdate(candidateId, {
    hasResume: count > 0,
  });
};

module.exports = {
  listResumes,
  getResumeById,
  getResumeDownload,
  syncCandidateResumeFlag,
};
