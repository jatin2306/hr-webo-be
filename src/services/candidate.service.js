const mongoose = require('mongoose');
const Candidate = require('../models/Candidate');
const {
  CANDIDATE_STATUS,
  INTERVIEW_RESULT,
  INTERVIEW_ROUND_STATUS,
  REJECTION_REASONS,
  ACTIVITY_TYPES,
} = require('../models/Candidate');
const Resume = require('../models/Resume');
const Email = require('../models/Email');
const ApiError = require('../utils/ApiError');
const { getDownloadUrl, readStoredFile } = require('../utils/storage');
const {
  evaluateCandidate,
  REJECTION_REASON_SUGGESTIONS,
} = require('../utils/candidateEvaluation');

const escapeRegex = (value = '') =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ACTIVE_STATUSES = [
  CANDIDATE_STATUS.NEW,
  CANDIDATE_STATUS.UNDER_REVIEW,
  CANDIDATE_STATUS.SHORTLISTED,
  CANDIDATE_STATUS.INTERVIEW_SCHEDULED,
  CANDIDATE_STATUS.INTERVIEW_COMPLETED,
  CANDIDATE_STATUS.SELECTED,
  CANDIDATE_STATUS.OFFER_RELEASED,
  CANDIDATE_STATUS.HIRED,
  CANDIDATE_STATUS.REJECTED,
  CANDIDATE_STATUS.ON_HOLD,
];

const actorMeta = (admin) => ({
  performedBy: admin?._id || null,
  performedByName: admin?.name || null,
  performedByEmail: admin?.email || null,
});

const pushActivity = (candidate, entry) => {
  candidate.applicationHistory.push({
    date: new Date(),
    type: entry.action,
    note: entry.message || '',
    status: entry.toStatus || candidate.status || '',
    action: entry.action,
    message: entry.message || '',
    fromStatus: entry.fromStatus || null,
    toStatus: entry.toStatus || null,
    meta: entry.meta || {},
    performedBy: entry.performedBy || null,
    performedByName: entry.performedByName || null,
    performedByEmail: entry.performedByEmail || null,
  });
};

const assertOwnedCandidate = async (adminId, candidateId) => {
  if (!mongoose.Types.ObjectId.isValid(candidateId)) {
    throw new ApiError(400, 'Invalid candidate ID');
  }

  const candidate = await Candidate.findOne({
    _id: candidateId,
    connectedBy: adminId,
  });

  if (!candidate) {
    throw new ApiError(404, 'Candidate not found');
  }

  return candidate;
};

const withRecruitmentDetails = (candidateDoc) => {
  const candidate =
    typeof candidateDoc.toObject === 'function'
      ? candidateDoc.toObject({ virtuals: true })
      : { ...candidateDoc };

  const evaluation = candidate.evaluation || {};
  const hasEval =
    evaluation.overallMatchPercentage !== null &&
    evaluation.overallMatchPercentage !== undefined;

  candidate.recruitmentDetails = {
    currentStatus: candidate.status,
    interviewSummary: candidate.interviewSummary || {
      totalInterviewRounds: (candidate.interviews || []).length,
      completedRounds: (candidate.interviews || []).filter(
        (r) => r.status === INTERVIEW_ROUND_STATUS.COMPLETED
      ).length,
      pendingRounds: (candidate.interviews || []).filter(
        (r) => r.status === INTERVIEW_ROUND_STATUS.SCHEDULED
      ).length,
      currentInterviewRound: null,
    },
    interviews: candidate.interviews || [],
    evaluation: {
      ...evaluation,
      displayScore: hasEval
        ? `${evaluation.overallMatchPercentage}%`
        : 'Not Evaluated',
      evaluated: hasEval,
    },
    rejection: candidate.status === CANDIDATE_STATUS.REJECTED
      ? candidate.rejection || null
      : candidate.rejection?.rejectedAt
        ? candidate.rejection
        : null,
    hrNotes: candidate.internalNotes || '',
    lastStatusUpdate: candidate.statusUpdatedAt || null,
  };

  return candidate;
};

const listCandidates = async (adminId, query = {}) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;
  const sortBy = query.sortBy || 'applicationDate';
  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;

  const filter = { connectedBy: adminId };

  if (query.search) {
    const term = String(query.search).trim();
    const regex = new RegExp(escapeRegex(term), 'i');

    // Regex search (not $text) so partial name/email/phone matches work
    // e.g. "Harsh" matches "Harsh Anand".
    const searchOr = [
      { fullName: regex },
      { email: regex },
      { phone: regex },
      { alternatePhone: regex },
      { currentDesignation: regex },
      { currentCompany: regex },
      { location: regex },
      { totalExperience: regex },
      { technicalSkills: regex },
    ];

    const matchingEmailIds = await Email.find({
      connectedBy: adminId,
      $or: [{ subject: regex }, { senderEmail: regex }, { senderName: regex }],
    })
      .select('_id')
      .limit(200)
      .lean();

    if (matchingEmailIds.length) {
      searchOr.push({
        sourceEmail: { $in: matchingEmailIds.map((doc) => doc._id) },
      });
    }

    filter.$or = searchOr;
  }

  if (query.status) {
    filter.status = query.status;
  }

  if (query.source) {
    filter.source = query.source;
  }

  if (query.appliedPosition) {
    filter.appliedPosition = {
      $regex: escapeRegex(String(query.appliedPosition).trim()),
      $options: 'i',
    };
  }

  if (query.jobId) {
    filter.jobId = String(query.jobId).trim();
  }

  if (query.extractionStatus) {
    filter.extractionStatus = query.extractionStatus;
  }

  if (query.needsManualReview === 'true' || query.needsManualReview === true) {
    filter.needsManualReview = true;
  } else if (
    query.needsManualReview === 'false' ||
    query.needsManualReview === false
  ) {
    filter.needsManualReview = false;
  }

  if (query.gmailAccountId) {
    if (!mongoose.Types.ObjectId.isValid(query.gmailAccountId)) {
      throw new ApiError(400, 'Invalid gmailAccountId');
    }
    filter.gmailAccount = query.gmailAccountId;
  }

  if (query.skill) {
    filter.technicalSkills = {
      $elemMatch: {
        $regex: escapeRegex(String(query.skill).trim()),
        $options: 'i',
      },
    };
  }

  if (query.location) {
    filter.location = {
      $regex: escapeRegex(String(query.location).trim()),
      $options: 'i',
    };
  }

  if (query.designation) {
    filter.currentDesignation = {
      $regex: escapeRegex(String(query.designation).trim()),
      $options: 'i',
    };
  }

  if (query.experience) {
    filter.totalExperience = {
      $regex: escapeRegex(String(query.experience).trim()),
      $options: 'i',
    };
  }

  if (query.from) {
    const fromDate = new Date(query.from);
    if (Number.isNaN(fromDate.getTime())) {
      throw new ApiError(400, 'Invalid from date');
    }
    filter.applicationDate = { ...(filter.applicationDate || {}), $gte: fromDate };
  }

  if (query.to) {
    const toDate = new Date(query.to);
    if (Number.isNaN(toDate.getTime())) {
      throw new ApiError(400, 'Invalid to date');
    }
    filter.applicationDate = { ...(filter.applicationDate || {}), $lte: toDate };
  }

  const allowedSort = new Set([
    'applicationDate',
    'createdAt',
    'updatedAt',
    'fullName',
    'extractionStatus',
    'status',
    'statusUpdatedAt',
  ]);
  const sortField = allowedSort.has(sortBy) ? sortBy : 'applicationDate';

  const [candidates, total] = await Promise.all([
    Candidate.find(filter)
      .sort({ [sortField]: sortOrder })
      .skip(skip)
      .limit(limit)
      .populate('primaryResume', 'originalFilename extractionStatus version storageUrl')
      .populate('sourceEmail', 'subject senderEmail receivedAt')
      .populate('gmailAccount', 'email')
      .lean({ virtuals: true }),
    Candidate.countDocuments(filter),
  ]);

  return {
    candidates: candidates.map(withRecruitmentDetails),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
      hasNextPage: page * limit < total,
      hasPrevPage: page > 1,
    },
    statusOptions: ACTIVE_STATUSES,
  };
};

const getCandidateById = async (adminId, candidateId) => {
  const candidate = await Candidate.findOne({
    _id: candidateId,
    connectedBy: adminId,
  })
    .populate('resumes')
    .populate('primaryResume')
    .populate('sourceEmail', 'subject senderEmail senderName receivedAt category')
    .populate('gmailAccount', 'email connectionStatus')
    .populate('statusUpdatedBy', 'name email')
    .populate('rejection.rejectedBy', 'name email');

  if (!candidate) {
    if (!mongoose.Types.ObjectId.isValid(candidateId)) {
      throw new ApiError(400, 'Invalid candidate ID');
    }
    throw new ApiError(404, 'Candidate not found');
  }

  return withRecruitmentDetails(candidate);
};

const getCandidateResumes = async (adminId, candidateId) => {
  const owned = await assertOwnedCandidate(adminId, candidateId);

  const resumes = await Resume.find({
    candidate: candidateId,
    connectedBy: adminId,
  })
    .sort({ version: 1, createdAt: 1 })
    .lean();

  return {
    candidate: { _id: owned._id, fullName: owned.fullName, email: owned.email },
    resumes,
  };
};

const getCandidateStats = async (adminId) => {
  const objectAdminId = new mongoose.Types.ObjectId(adminId);

  const [total, needsManualReview, byExtraction, byRecruitmentStatus, withSkills] =
    await Promise.all([
      Candidate.countDocuments({ connectedBy: adminId }),
      Candidate.countDocuments({ connectedBy: adminId, needsManualReview: true }),
      Candidate.aggregate([
        { $match: { connectedBy: objectAdminId } },
        { $group: { _id: '$extractionStatus', count: { $sum: 1 } } },
      ]),
      Candidate.aggregate([
        { $match: { connectedBy: objectAdminId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Candidate.countDocuments({
        connectedBy: adminId,
        technicalSkills: { $exists: true, $ne: [] },
      }),
    ]);

  const extractionCounts = {
    pending: 0,
    processing: 0,
    completed: 0,
    partial: 0,
    failed: 0,
  };

  for (const row of byExtraction) {
    if (row._id && Object.prototype.hasOwnProperty.call(extractionCounts, row._id)) {
      extractionCounts[row._id] = row.count;
    }
  }

  const statusMap = Object.fromEntries(
    byRecruitmentStatus.map((row) => [row._id, row.count])
  );

  const countStatus = (...keys) =>
    keys.reduce((sum, key) => sum + (statusMap[key] || 0), 0);

  return {
    total,
    needsManualReview,
    withSkills,
    byExtractionStatus: extractionCounts,
    byStatus: {
      new: countStatus(CANDIDATE_STATUS.NEW),
      under_review: countStatus(
        CANDIDATE_STATUS.UNDER_REVIEW,
        CANDIDATE_STATUS.SCREENING
      ),
      shortlisted: countStatus(CANDIDATE_STATUS.SHORTLISTED),
      interview_scheduled: countStatus(
        CANDIDATE_STATUS.INTERVIEW_SCHEDULED,
        CANDIDATE_STATUS.INTERVIEW
      ),
      interview_completed: countStatus(CANDIDATE_STATUS.INTERVIEW_COMPLETED),
      selected: countStatus(CANDIDATE_STATUS.SELECTED),
      offer_released: countStatus(
        CANDIDATE_STATUS.OFFER_RELEASED,
        CANDIDATE_STATUS.OFFERED
      ),
      hired: countStatus(CANDIDATE_STATUS.HIRED),
      rejected: countStatus(CANDIDATE_STATUS.REJECTED),
      on_hold: countStatus(CANDIDATE_STATUS.ON_HOLD),
    },
    // Flat aliases for dashboards
    newCandidates: countStatus(CANDIDATE_STATUS.NEW),
    shortlisted: countStatus(CANDIDATE_STATUS.SHORTLISTED),
    interviewsScheduled: countStatus(
      CANDIDATE_STATUS.INTERVIEW_SCHEDULED,
      CANDIDATE_STATUS.INTERVIEW
    ),
    interviewsCompleted: countStatus(CANDIDATE_STATUS.INTERVIEW_COMPLETED),
    selected: countStatus(CANDIDATE_STATUS.SELECTED),
    hired: countStatus(CANDIDATE_STATUS.HIRED),
    rejected: countStatus(CANDIDATE_STATUS.REJECTED),
    onHold: countStatus(CANDIDATE_STATUS.ON_HOLD),
  };
};

const listResumes = async (adminId, query = {}) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { connectedBy: adminId };

  if (query.extractionStatus) {
    filter.extractionStatus = query.extractionStatus;
  }

  if (query.candidateId) {
    if (!mongoose.Types.ObjectId.isValid(query.candidateId)) {
      throw new ApiError(400, 'Invalid candidateId');
    }
    filter.candidate = query.candidateId;
  }

  if (query.search) {
    filter.originalFilename = new RegExp(String(query.search).trim(), 'i');
  }

  const [resumes, total] = await Promise.all([
    Resume.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('candidate', 'fullName email')
      .populate('email', 'subject receivedAt')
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

const getResumeDownload = async (adminId, resumeId) => {
  if (!mongoose.Types.ObjectId.isValid(resumeId)) {
    throw new ApiError(400, 'Invalid resume ID');
  }

  const resume = await Resume.findOne({
    _id: resumeId,
    connectedBy: adminId,
  });

  if (!resume) {
    throw new ApiError(404, 'Resume not found');
  }

  const downloadUrl = await getDownloadUrl({
    storageKey: resume.storageKey,
    storageProvider: resume.storageProvider,
    storageUrl: resume.storageUrl,
  });

  let fileBuffer = null;
  if (
    resume.storageProvider === 'local' ||
    resume.storageProvider === 'gridfs'
  ) {
    fileBuffer = await readStoredFile({
      storageKey: resume.storageKey,
      storageProvider: resume.storageProvider,
    });
  }

  return {
    resume,
    downloadUrl,
    fileBuffer,
  };
};

const EDITABLE_FIELDS = [
  'fullName',
  'email',
  'phone',
  'alternatePhone',
  'location',
  'currentCompany',
  'currentDesignation',
  'totalExperience',
  'relevantExperience',
  'technicalSkills',
  'previousCompanies',
  'education',
  'degree',
  'university',
  'graduationYear',
  'certifications',
  'linkedinUrl',
  'portfolioUrl',
  'currentSalary',
  'expectedSalary',
  'noticePeriod',
  'internalNotes',
  'needsManualReview',
  'extractionStatus',
];

const updateCandidate = async (adminId, candidateId, payload = {}, admin = null) => {
  const candidate = await assertOwnedCandidate(adminId, candidateId);
  const actor = actorMeta(admin);

  EDITABLE_FIELDS.forEach((field) => {
    if (payload[field] !== undefined) {
      candidate[field] = payload[field];
    }
  });

  if (payload.status !== undefined && payload.status !== candidate.status) {
    if (!Object.values(CANDIDATE_STATUS).includes(payload.status)) {
      throw new ApiError(400, 'Invalid candidate status');
    }
    const fromStatus = candidate.status;
    candidate.status = payload.status;
    candidate.statusUpdatedAt = new Date();
    candidate.statusUpdatedBy = admin?._id || null;
    pushActivity(candidate, {
      action: ACTIVITY_TYPES.STATUS_CHANGE,
      message: `Status changed from ${fromStatus} to ${payload.status}`,
      fromStatus,
      toStatus: payload.status,
      ...actor,
    });
  }

  if (payload.markReviewed === true) {
    candidate.needsManualReview = false;
    candidate.reviewedAt = new Date();
    pushActivity(candidate, {
      action: ACTIVITY_TYPES.REVIEW,
      message: 'Marked as reviewed',
      toStatus: candidate.status,
      ...actor,
    });
  }

  if (payload.historyNote || payload.internalNotesNote) {
    const note = String(payload.historyNote || payload.internalNotesNote);
    pushActivity(candidate, {
      action: ACTIVITY_TYPES.NOTE,
      message: note,
      toStatus: candidate.status,
      ...actor,
    });
  }

  await candidate.save();
  return withRecruitmentDetails(candidate);
};

const updateCandidateStatus = async (adminId, candidateId, payload = {}, admin = null) => {
  const { status, note } = payload;
  if (!status || !Object.values(CANDIDATE_STATUS).includes(status)) {
    throw new ApiError(400, `Invalid status. Allowed: ${ACTIVE_STATUSES.join(', ')}`);
  }

  if (status === CANDIDATE_STATUS.REJECTED) {
    throw new ApiError(
      400,
      'Use POST /api/candidates/:id/reject to reject a candidate with a reason'
    );
  }

  const candidate = await assertOwnedCandidate(adminId, candidateId);
  const fromStatus = candidate.status;
  const actor = actorMeta(admin);

  if (fromStatus === status) {
    return withRecruitmentDetails(candidate);
  }

  candidate.status = status;
  candidate.statusUpdatedAt = new Date();
  candidate.statusUpdatedBy = admin?._id || null;

  pushActivity(candidate, {
    action: ACTIVITY_TYPES.STATUS_CHANGE,
    message: note
      ? `Status changed from ${fromStatus} to ${status}. ${note}`
      : `Status changed from ${fromStatus} to ${status}`,
    fromStatus,
    toStatus: status,
    meta: note ? { note } : {},
    ...actor,
  });

  await candidate.save();
  return withRecruitmentDetails(candidate);
};

const addInterviewRound = async (adminId, candidateId, payload = {}, admin = null) => {
  const candidate = await assertOwnedCandidate(adminId, candidateId);
  const actor = actorMeta(admin);

  const nextRound =
    payload.roundNumber ||
    (candidate.interviews.reduce(
      (max, round) => Math.max(max, round.roundNumber || 0),
      0
    ) + 1);

  if (payload.rating !== undefined && payload.rating !== null) {
    const rating = Number(payload.rating);
    if (Number.isNaN(rating) || rating < 1 || rating > 5) {
      throw new ApiError(400, 'Interview rating must be between 1 and 5');
    }
  }

  if (payload.result && !Object.values(INTERVIEW_RESULT).includes(payload.result)) {
    throw new ApiError(400, 'Invalid interview result');
  }

  if (payload.status && !Object.values(INTERVIEW_ROUND_STATUS).includes(payload.status)) {
    throw new ApiError(400, 'Invalid interview round status');
  }

  const round = {
    roundNumber: nextRound,
    roundName: payload.roundName || `Round ${nextRound}`,
    interviewDate: payload.interviewDate ? new Date(payload.interviewDate) : null,
    interviewerName: payload.interviewerName || '',
    feedback: payload.feedback || '',
    rating: payload.rating !== undefined && payload.rating !== null
      ? Number(payload.rating)
      : null,
    result: payload.result || INTERVIEW_RESULT.PENDING,
    status: payload.status || INTERVIEW_ROUND_STATUS.SCHEDULED,
    createdBy: admin?._id || null,
  };

  candidate.interviews.push(round);

  if (
    candidate.status === CANDIDATE_STATUS.NEW ||
    candidate.status === CANDIDATE_STATUS.UNDER_REVIEW ||
    candidate.status === CANDIDATE_STATUS.SHORTLISTED ||
    candidate.status === CANDIDATE_STATUS.SCREENING
  ) {
    const fromStatus = candidate.status;
    candidate.status = CANDIDATE_STATUS.INTERVIEW_SCHEDULED;
    candidate.statusUpdatedAt = new Date();
    candidate.statusUpdatedBy = admin?._id || null;
    pushActivity(candidate, {
      action: ACTIVITY_TYPES.STATUS_CHANGE,
      message: `Status auto-updated to interview_scheduled after adding Round ${nextRound}`,
      fromStatus,
      toStatus: CANDIDATE_STATUS.INTERVIEW_SCHEDULED,
      ...actor,
    });
  }

  pushActivity(candidate, {
    action: ACTIVITY_TYPES.INTERVIEW_ADDED,
    message: `Interview round ${nextRound} added${
      round.interviewerName ? ` with ${round.interviewerName}` : ''
    }`,
    toStatus: candidate.status,
    meta: { roundNumber: nextRound, roundName: round.roundName },
    ...actor,
  });

  await candidate.save();
  return withRecruitmentDetails(candidate);
};

const updateInterviewRound = async (
  adminId,
  candidateId,
  roundId,
  payload = {},
  admin = null
) => {
  const candidate = await assertOwnedCandidate(adminId, candidateId);
  const actor = actorMeta(admin);

  const round = candidate.interviews.id(roundId);
  if (!round) {
    throw new ApiError(404, 'Interview round not found');
  }

  if (payload.roundName !== undefined) round.roundName = payload.roundName;
  if (payload.interviewDate !== undefined) {
    round.interviewDate = payload.interviewDate
      ? new Date(payload.interviewDate)
      : null;
  }
  if (payload.interviewerName !== undefined) {
    round.interviewerName = payload.interviewerName;
  }
  if (payload.feedback !== undefined) round.feedback = payload.feedback;

  if (payload.rating !== undefined) {
    if (payload.rating === null || payload.rating === '') {
      round.rating = null;
    } else {
      const rating = Number(payload.rating);
      if (Number.isNaN(rating) || rating < 1 || rating > 5) {
        throw new ApiError(400, 'Interview rating must be between 1 and 5');
      }
      round.rating = rating;
    }
  }

  if (payload.result !== undefined) {
    if (!Object.values(INTERVIEW_RESULT).includes(payload.result)) {
      throw new ApiError(400, 'Invalid interview result');
    }
    round.result = payload.result;
  }

  if (payload.status !== undefined) {
    if (!Object.values(INTERVIEW_ROUND_STATUS).includes(payload.status)) {
      throw new ApiError(400, 'Invalid interview round status');
    }
    round.status = payload.status;
  }

  // Auto-complete round when feedback/result provided
  if (
    (payload.feedback || payload.result === INTERVIEW_RESULT.PASSED ||
      payload.result === INTERVIEW_RESULT.FAILED) &&
    round.status === INTERVIEW_ROUND_STATUS.SCHEDULED &&
    payload.status === undefined
  ) {
    round.status = INTERVIEW_ROUND_STATUS.COMPLETED;
  }

  const allCompleted =
    candidate.interviews.length > 0 &&
    candidate.interviews.every(
      (item) =>
        item.status === INTERVIEW_ROUND_STATUS.COMPLETED ||
        item.status === INTERVIEW_ROUND_STATUS.CANCELLED
    );

  if (
    allCompleted &&
    candidate.status === CANDIDATE_STATUS.INTERVIEW_SCHEDULED
  ) {
    const fromStatus = candidate.status;
    candidate.status = CANDIDATE_STATUS.INTERVIEW_COMPLETED;
    candidate.statusUpdatedAt = new Date();
    candidate.statusUpdatedBy = admin?._id || null;
    pushActivity(candidate, {
      action: ACTIVITY_TYPES.STATUS_CHANGE,
      message: 'Status auto-updated to interview_completed',
      fromStatus,
      toStatus: CANDIDATE_STATUS.INTERVIEW_COMPLETED,
      ...actor,
    });
  }

  pushActivity(candidate, {
    action: ACTIVITY_TYPES.INTERVIEW_UPDATED,
    message: `Interview round ${round.roundNumber} updated`,
    toStatus: candidate.status,
    meta: {
      roundId: round._id,
      roundNumber: round.roundNumber,
      result: round.result,
      rating: round.rating,
    },
    ...actor,
  });

  await candidate.save();
  return withRecruitmentDetails(candidate);
};

const updateCandidateEvaluation = async (
  adminId,
  candidateId,
  payload = {},
  admin = null
) => {
  const candidate = await assertOwnedCandidate(adminId, candidateId);
  const actor = actorMeta(admin);

  const result = evaluateCandidate(candidate, {
    requiredSkills: payload.requiredSkills || [],
    preferredSkills: payload.preferredSkills || [],
    minExperienceYears: payload.minExperienceYears,
  });

  candidate.evaluation = {
    requiredSkillsMatched: result.requiredSkillsMatched,
    missingRequiredSkills: result.missingRequiredSkills,
    preferredSkillsMatched: result.preferredSkillsMatched,
    experienceMatch: result.experienceMatch,
    overallMatchPercentage: result.overallMatchPercentage,
    evaluatedAt: result.evaluated ? new Date() : null,
    evaluatedBy: result.evaluated ? admin?._id || null : null,
    jobRequirements: result.jobRequirements,
    notes: payload.notes || candidate.evaluation?.notes || '',
  };

  pushActivity(candidate, {
    action: ACTIVITY_TYPES.EVALUATION_UPDATED,
    message: result.evaluated
      ? `Evaluation updated — match ${result.overallMatchPercentage}%`
      : 'Evaluation cleared — Not Evaluated (no job requirements provided)',
    toStatus: candidate.status,
    meta: {
      overallMatchPercentage: result.overallMatchPercentage,
      evaluated: result.evaluated,
    },
    ...actor,
  });

  await candidate.save();
  return withRecruitmentDetails(candidate);
};

const rejectCandidate = async (adminId, candidateId, payload = {}, admin = null) => {
  const candidate = await assertOwnedCandidate(adminId, candidateId);
  const actor = actorMeta(admin);

  const reason = String(payload.reason || '').trim();
  const stage = String(payload.stage || '').trim();
  const comments = String(payload.comments || '').trim();

  if (!reason) {
    throw new ApiError(400, 'Rejection reason is required');
  }
  if (!stage) {
    throw new ApiError(400, 'Rejection stage is required');
  }
  if (!comments) {
    throw new ApiError(400, 'Additional comments are required when rejecting a candidate');
  }

  const fromStatus = candidate.status;
  candidate.status = CANDIDATE_STATUS.REJECTED;
  candidate.statusUpdatedAt = new Date();
  candidate.statusUpdatedBy = admin?._id || null;

  candidate.rejection = {
    reason,
    customReason: payload.customReason || (reason === 'Other' ? comments : null),
    stage,
    comments: comments || null,
    rejectedBy: admin?._id || null,
    rejectedByName: admin?.name || null,
    rejectedByEmail: admin?.email || null,
    rejectedAt: new Date(),
  };

  pushActivity(candidate, {
    action: ACTIVITY_TYPES.REJECTION,
    message: `Candidate rejected at ${stage}: ${reason}`,
    fromStatus,
    toStatus: CANDIDATE_STATUS.REJECTED,
    meta: {
      reason,
      stage,
      comments: comments || null,
    },
    ...actor,
  });

  await candidate.save();
  return withRecruitmentDetails(candidate);
};

const getCandidateHistory = async (adminId, candidateId) => {
  const candidate = await assertOwnedCandidate(adminId, candidateId);

  const history = [...(candidate.applicationHistory || [])].sort(
    (a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0)
  );

  return {
    candidateId: candidate._id,
    fullName: candidate.fullName,
    status: candidate.status,
    history,
  };
};

const getRecruitmentMeta = () => ({
  statuses: ACTIVE_STATUSES,
  rejectionReasons: REJECTION_REASON_SUGGESTIONS,
  interviewResults: Object.values(INTERVIEW_RESULT),
  interviewRoundStatuses: Object.values(INTERVIEW_ROUND_STATUS),
});

module.exports = {
  listCandidates,
  getCandidateById,
  getCandidateResumes,
  getCandidateStats,
  listResumes,
  getResumeDownload,
  updateCandidate,
  updateCandidateStatus,
  addInterviewRound,
  updateInterviewRound,
  updateCandidateEvaluation,
  rejectCandidate,
  getCandidateHistory,
  getRecruitmentMeta,
  CANDIDATE_STATUS,
  REJECTION_REASONS,
  ACTIVE_STATUSES,
};
