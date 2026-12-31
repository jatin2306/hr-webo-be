const crypto = require('crypto');
const path = require('path');
const Admin = require('../models/Admin');
const Candidate = require('../models/Candidate');
const {
  CANDIDATE_SOURCE,
  CANDIDATE_STATUS,
  ACTIVITY_TYPES,
  EXTRACTION_STATUS,
} = require('../models/Candidate');
const Resume = require('../models/Resume');
const { RESUME_STATUS } = require('../models/Resume');
const { storeFile } = require('../utils/storage');
const { RESUME_EXTENSIONS } = require('../utils/resumeIdentify');
const { processResume } = require('./resumeProcess.service');
const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const { findActiveJob } = require('./jobPosting.service');

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const hashBuffer = (buffer) =>
  crypto.createHash('sha256').update(buffer).digest('hex');

const normalizeEmail = (email) =>
  String(email || '')
    .trim()
    .toLowerCase();

const parseSkills = (value) => {
  if (Array.isArray(value)) {
    return [...new Set(value.map((s) => String(s).trim()).filter(Boolean))];
  }

  return [
    ...new Set(
      String(value || '')
        .split(/[,;|\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    ),
  ];
};

const resolveOwnerAdmin = async () => {
  if (env.websiteApplicationsAdminId) {
    const byId = await Admin.findOne({
      _id: env.websiteApplicationsAdminId,
      isActive: true,
    });
    if (byId) return byId;
  }

  const ownerEmail = normalizeEmail(
    env.websiteApplicationsAdminEmail || process.env.ADMIN_EMAIL || ''
  );

  if (ownerEmail) {
    const byEmail = await Admin.findOne({ email: ownerEmail, isActive: true });
    if (byEmail) return byEmail;
  }

  const first = await Admin.findOne({ isActive: true }).sort({ createdAt: 1 });
  if (!first) {
    throw new ApiError(
      503,
      'Job applications are temporarily unavailable. Please try again later.'
    );
  }

  return first;
};

const validateResumeFile = (file) => {
  if (!file) {
    throw new ApiError(400, 'Resume upload is required (PDF, DOC, or DOCX)');
  }

  const ext = path.extname(file.originalname || '').replace('.', '').toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();

  if (!RESUME_EXTENSIONS.has(ext)) {
    throw new ApiError(400, 'Resume must be a PDF, DOC, or DOCX file');
  }

  if (mime && !ALLOWED_MIME_TYPES.has(mime) && mime !== 'application/octet-stream') {
    throw new ApiError(400, 'Invalid resume file type');
  }

  if (file.size > env.attachmentMaxBytes) {
    throw new ApiError(
      400,
      `Resume file exceeds maximum size of ${Math.round(env.attachmentMaxBytes / (1024 * 1024))}MB`
    );
  }
};

const validateApplicationPayload = (body = {}) => {
  const fullName = String(body.fullName || '').trim();
  const email = normalizeEmail(body.email);
  const phone = String(body.phone || '').trim();
  const appliedPosition = String(
    body.appliedPosition || body.jobPosition || body.applyingFor || ''
  ).trim();
  const jobId = String(body.jobId || body.jobID || body.job_id || '').trim();
  const totalExperience = String(
    body.totalExperience || body.experienceYears || ''
  ).trim();
  const location = String(body.currentLocation || body.location || '').trim();
  const technicalSkills = parseSkills(body.primarySkills || body.technicalSkills);
  const currentSalary = String(body.currentCtc || body.currentSalary || '').trim();
  const expectedSalary = String(
    body.expectedCtc || body.expectedSalary || ''
  ).trim();
  const noticePeriod = String(body.noticePeriod || '').trim();
  const linkedinUrl = String(body.linkedinUrl || body.linkedin || '').trim();

  const errors = [];
  if (!fullName) errors.push('Full name is required');
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    errors.push('A valid email address is required');
  }
  if (!phone || phone.length < 7) errors.push('Phone number is required');
  if (!appliedPosition) errors.push('Applying for / job position is required');
  if (!jobId) errors.push('Job ID is required');
  if (!totalExperience) errors.push('Total experience in years is required');
  if (!location) errors.push('Current location is required');
  if (!technicalSkills.length) errors.push('Primary skills are required');
  if (!expectedSalary) errors.push('Expected CTC is required');
  if (!noticePeriod) errors.push('Notice period is required');

  if (linkedinUrl) {
    try {
      const parsed = new URL(linkedinUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        errors.push('LinkedIn profile URL must be a valid http(s) URL');
      }
    } catch {
      errors.push('LinkedIn profile URL is invalid');
    }
  }

  if (errors.length) {
    throw new ApiError(400, errors[0], errors);
  }

  return {
    fullName,
    email,
    phone,
    appliedPosition,
    jobId,
    totalExperience,
    location,
    technicalSkills,
    currentSalary: currentSalary || null,
    expectedSalary,
    noticePeriod,
    linkedinUrl: linkedinUrl || null,
  };
};

const applyManualFields = (candidate, fields) => {
  candidate.fullName = fields.fullName;
  candidate.email = fields.email;
  candidate.phone = fields.phone;
  candidate.appliedPosition = fields.appliedPosition;
  candidate.jobId = fields.jobId;
  candidate.totalExperience = fields.totalExperience;
  candidate.location = fields.location;
  candidate.technicalSkills = fields.technicalSkills;
  candidate.expectedSalary = fields.expectedSalary;
  candidate.noticePeriod = fields.noticePeriod;
  if (fields.currentSalary) {
    candidate.currentSalary = fields.currentSalary;
  }
  if (fields.linkedinUrl) {
    candidate.linkedinUrl = fields.linkedinUrl;
  }
  if (!candidate.currentDesignation) {
    candidate.currentDesignation = fields.appliedPosition;
  }
};

const pushWebsiteActivity = (candidate, message, meta = {}) => {
  candidate.applicationHistory.push({
    date: new Date(),
    type: ACTIVITY_TYPES.APPLICATION_SUBMITTED,
    note: message,
    status: candidate.status || '',
    action: ACTIVITY_TYPES.APPLICATION_SUBMITTED,
    message,
    toStatus: candidate.status || null,
    meta,
    performedBy: null,
    performedByName: 'Website Applicant',
    performedByEmail: candidate.email || null,
  });
};

/**
 * Public website job application — upsert into Candidate collection.
 */
const submitJobApplication = async ({ body, file }) => {
  // Honeypot: bots fill hidden fields; accept silently without storing
  if (String(body.website || body.companyUrl || body.fax || '').trim()) {
    return {
      accepted: true,
      duplicate: false,
      spamFiltered: true,
      candidateId: null,
      message: 'Application submitted successfully',
    };
  }

  const fields = validateApplicationPayload(body);
  const activeJob = await findActiveJob(fields.jobId);
  if (!activeJob) {
    throw new ApiError(400, 'This job is no longer accepting applications');
  }
  fields.jobId = activeJob.jobId || activeJob.slug;
  fields.appliedPosition = activeJob.title;
  validateResumeFile(file);

  const admin = await resolveOwnerAdmin();
  const contentHash = hashBuffer(file.buffer);

  const stored = await storeFile({
    buffer: file.buffer,
    filename: file.originalname,
    mimeType: file.mimetype,
    keyPrefix: `resumes/website/${admin._id}`,
  });

  let candidate = await Candidate.findOne({
    connectedBy: admin._id,
    email: fields.email,
  });

  const isDuplicate = Boolean(candidate);

  let resumeVersion = 1;
  if (candidate) {
    resumeVersion = (await Resume.countDocuments({ candidate: candidate._id })) + 1;
  }

  const duplicateFile = await Resume.findOne({
    connectedBy: admin._id,
    contentHash,
  }).sort({ createdAt: 1 });

  const resume = await Resume.create({
    candidate: candidate?._id || null,
    email: null,
    gmailAccount: null,
    connectedBy: admin._id,
    originalFilename: file.originalname,
    mimeType: file.mimetype,
    size: file.size || file.buffer.length,
    contentHash,
    storageKey: stored.storageKey,
    storageUrl: stored.storageUrl,
    storageProvider: stored.storageProvider,
    version: resumeVersion,
    isDuplicateFile: Boolean(duplicateFile),
    duplicateOf: duplicateFile?._id || null,
    extractionStatus: RESUME_STATUS.PENDING,
  });

  if (candidate) {
    applyManualFields(candidate, fields);
    if (!Array.isArray(candidate.sources) || !candidate.sources.length) {
      candidate.sources = [candidate.source || CANDIDATE_SOURCE.GMAIL];
    }
    if (!candidate.sources.includes(CANDIDATE_SOURCE.WEBSITE)) {
      candidate.sources.push(CANDIDATE_SOURCE.WEBSITE);
    }
    if (!candidate.resumes.map(String).includes(String(resume._id))) {
      candidate.resumes.push(resume._id);
    }
    candidate.primaryResume = resume._id;
    candidate.applicationDate = new Date();
    pushWebsiteActivity(
      candidate,
      `Re-applied via website for ${fields.appliedPosition} (jobId: ${fields.jobId})`,
      {
        source: CANDIDATE_SOURCE.WEBSITE,
        appliedPosition: fields.appliedPosition,
        jobId: fields.jobId,
        resumeId: resume._id,
      }
    );
    await candidate.save();
  } else {
    candidate = await Candidate.create({
      connectedBy: admin._id,
      source: CANDIDATE_SOURCE.WEBSITE,
      sources: [CANDIDATE_SOURCE.WEBSITE],
      appliedPosition: fields.appliedPosition,
      jobId: fields.jobId,
      fullName: fields.fullName,
      email: fields.email,
      phone: fields.phone,
      location: fields.location,
      totalExperience: fields.totalExperience,
      technicalSkills: fields.technicalSkills,
      currentSalary: fields.currentSalary,
      expectedSalary: fields.expectedSalary,
      noticePeriod: fields.noticePeriod,
      linkedinUrl: fields.linkedinUrl,
      currentDesignation: fields.appliedPosition,
      primaryResume: resume._id,
      resumes: [resume._id],
      status: CANDIDATE_STATUS.NEW,
      applicationDate: new Date(),
      extractionStatus: EXTRACTION_STATUS.PENDING,
      needsManualReview: false,
      missingFields: [],
      applicationHistory: [
        {
          date: new Date(),
          type: ACTIVITY_TYPES.APPLICATION_SUBMITTED,
          note: `Applied via website for ${fields.appliedPosition} (jobId: ${fields.jobId})`,
          status: CANDIDATE_STATUS.NEW,
          action: ACTIVITY_TYPES.APPLICATION_SUBMITTED,
          message: `Applied via website for ${fields.appliedPosition} (jobId: ${fields.jobId})`,
          toStatus: CANDIDATE_STATUS.NEW,
          meta: {
            source: CANDIDATE_SOURCE.WEBSITE,
            appliedPosition: fields.appliedPosition,
            jobId: fields.jobId,
            resumeId: resume._id,
          },
          performedByName: 'Website Applicant',
          performedByEmail: fields.email,
        },
      ],
    });
  }

  resume.candidate = candidate._id;
  await resume.save();

  // Reuse existing resume parsing; mergeCandidateFields will not overwrite form data
  try {
    await processResume(resume._id);
  } catch (error) {
    // Application is already saved; parsing failure should not fail submission
    candidate.needsManualReview = true;
    candidate.extractionNotes = `Website application saved; resume parse issue: ${
      error.message || 'unknown'
    }`;
    await candidate.save();
  }

  // Re-apply manual fields after parse so form values always win
  const fresh = await Candidate.findById(candidate._id);
  if (fresh) {
    applyManualFields(fresh, fields);
    if (!Array.isArray(fresh.sources) || !fresh.sources.length) {
      fresh.sources = [fresh.source || CANDIDATE_SOURCE.WEBSITE];
    }
    if (!fresh.sources.includes(CANDIDATE_SOURCE.WEBSITE)) {
      fresh.sources.push(CANDIDATE_SOURCE.WEBSITE);
    }
    await fresh.save();
    candidate = fresh;
  }

  return {
    accepted: true,
    duplicate: isDuplicate,
    spamFiltered: false,
    candidateId: candidate._id,
    resumeId: resume._id,
    status: candidate.status,
    source: CANDIDATE_SOURCE.WEBSITE,
    message: isDuplicate
      ? 'Application updated for an existing candidate profile'
      : 'Application submitted successfully',
  };
};

module.exports = {
  submitJobApplication,
  validateApplicationPayload,
  normalizeEmail,
};
