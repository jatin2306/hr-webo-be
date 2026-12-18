const mongoose = require('mongoose');

const EXTRACTION_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  PARTIAL: 'partial',
  FAILED: 'failed',
};

const CANDIDATE_STATUS = {
  NEW: 'new',
  UNDER_REVIEW: 'under_review',
  SHORTLISTED: 'shortlisted',
  INTERVIEW_SCHEDULED: 'interview_scheduled',
  INTERVIEW_COMPLETED: 'interview_completed',
  SELECTED: 'selected',
  OFFER_RELEASED: 'offer_released',
  HIRED: 'hired',
  REJECTED: 'rejected',
  ON_HOLD: 'on_hold',
  // Legacy values preserved so existing documents remain valid
  SCREENING: 'screening',
  INTERVIEW: 'interview',
  OFFERED: 'offered',
  ARCHIVED: 'archived',
};

const INTERVIEW_RESULT = {
  PENDING: 'pending',
  PASSED: 'passed',
  FAILED: 'failed',
  ON_HOLD: 'on_hold',
};

const INTERVIEW_ROUND_STATUS = {
  SCHEDULED: 'scheduled',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

const REJECTION_REASONS = [
  'Skills Mismatch',
  'Insufficient Experience',
  'Salary Mismatch',
  'Technical Interview Failed',
  'Communication Issues',
  'Position Filled',
  'Candidate Not Responsive',
  'Other',
];

const CANDIDATE_SOURCE = {
  GMAIL: 'gmail',
  WEBSITE: 'website',
};

const ACTIVITY_TYPES = {
  STATUS_CHANGE: 'status_change',
  INTERVIEW_ADDED: 'interview_added',
  INTERVIEW_UPDATED: 'interview_updated',
  EVALUATION_UPDATED: 'evaluation_updated',
  NOTE: 'note',
  REVIEW: 'review',
  REJECTION: 'rejection',
  APPLICATION_SUBMITTED: 'application_submitted',
};

const interviewRoundSchema = new mongoose.Schema(
  {
    roundNumber: { type: Number, required: true, min: 1 },
    roundName: { type: String, default: '', trim: true },
    interviewDate: { type: Date, default: null },
    interviewerName: { type: String, default: '', trim: true },
    feedback: { type: String, default: '', trim: true },
    rating: { type: Number, min: 1, max: 5, default: null },
    result: {
      type: String,
      enum: Object.values(INTERVIEW_RESULT),
      default: INTERVIEW_RESULT.PENDING,
    },
    status: {
      type: String,
      enum: Object.values(INTERVIEW_ROUND_STATUS),
      default: INTERVIEW_ROUND_STATUS.SCHEDULED,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null,
    },
  },
  { timestamps: true }
);

const activityHistorySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: Object.values(ACTIVITY_TYPES),
      required: true,
    },
    message: { type: String, default: '' },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, default: null },
    // Backward-compatible fields used by older clients
    date: { type: Date, default: Date.now },
    type: { type: String, default: 'note' },
    note: { type: String, default: '' },
    status: { type: String, default: '' },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null,
    },
    performedByName: { type: String, default: null },
    performedByEmail: { type: String, default: null },
  },
  { _id: true }
);

const candidateSchema = new mongoose.Schema(
  {
    connectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
      index: true,
    },
    gmailAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GmailAccount',
      default: null,
      index: true,
    },
    sourceEmail: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Email',
      default: null,
    },
    source: {
      type: String,
      enum: Object.values(CANDIDATE_SOURCE),
      default: CANDIDATE_SOURCE.GMAIL,
      index: true,
    },
    sources: {
      type: [String],
      default: [CANDIDATE_SOURCE.GMAIL],
    },
    appliedPosition: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    jobId: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    primaryResume: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Resume',
      default: null,
    },
    resumes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Resume',
      },
    ],
    fullName: { type: String, default: null, trim: true, index: true },
    email: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
      index: true,
    },
    phone: { type: String, default: null, trim: true, index: true },
    alternatePhone: { type: String, default: null, trim: true },
    location: { type: String, default: null, trim: true, index: true },
    currentCompany: { type: String, default: null, trim: true },
    currentDesignation: { type: String, default: null, trim: true, index: true },
    totalExperience: { type: String, default: null, trim: true },
    relevantExperience: { type: String, default: null, trim: true },
    technicalSkills: { type: [String], default: [] },
    previousCompanies: { type: [String], default: [] },
    education: { type: String, default: null },
    degree: { type: String, default: null },
    university: { type: String, default: null },
    graduationYear: { type: String, default: null },
    certifications: { type: [String], default: [] },
    linkedinUrl: { type: String, default: null },
    portfolioUrl: { type: String, default: null },
    currentSalary: { type: String, default: null },
    expectedSalary: { type: String, default: null },
    noticePeriod: { type: String, default: null },
    applicationDate: { type: Date, default: Date.now, index: true },
    extractionStatus: {
      type: String,
      enum: Object.values(EXTRACTION_STATUS),
      default: EXTRACTION_STATUS.PENDING,
      index: true,
    },
    needsManualReview: { type: Boolean, default: false, index: true },
    missingFields: { type: [String], default: [] },
    extractionNotes: { type: String, default: null },
    internalNotes: { type: String, default: '' },

    status: {
      type: String,
      enum: Object.values(CANDIDATE_STATUS),
      default: CANDIDATE_STATUS.NEW,
      index: true,
    },
    statusUpdatedAt: { type: Date, default: null },
    statusUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null,
    },

    interviews: { type: [interviewRoundSchema], default: [] },

    evaluation: {
      requiredSkillsMatched: { type: [String], default: [] },
      missingRequiredSkills: { type: [String], default: [] },
      preferredSkillsMatched: { type: [String], default: [] },
      experienceMatch: { type: String, default: null },
      overallMatchPercentage: { type: Number, min: 0, max: 100, default: null },
      evaluatedAt: { type: Date, default: null },
      evaluatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Admin',
        default: null,
      },
      jobRequirements: {
        requiredSkills: { type: [String], default: [] },
        preferredSkills: { type: [String], default: [] },
        minExperienceYears: { type: Number, default: null },
      },
      notes: { type: String, default: '' },
    },

    rejection: {
      reason: { type: String, default: null },
      customReason: { type: String, default: null },
      stage: { type: String, default: null },
      comments: { type: String, default: null },
      rejectedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Admin',
        default: null,
      },
      rejectedByName: { type: String, default: null },
      rejectedByEmail: { type: String, default: null },
      rejectedAt: { type: Date, default: null },
    },

    // Kept name `applicationHistory` for backward compatibility
    applicationHistory: { type: [activityHistorySchema], default: [] },

    lastProcessedAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

candidateSchema.index({
  fullName: 'text',
  email: 'text',
  phone: 'text',
  currentDesignation: 'text',
  location: 'text',
  currentCompany: 'text',
});

candidateSchema.index(
  { connectedBy: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { email: { $type: 'string' } },
  }
);

candidateSchema.index({ connectedBy: 1, status: 1 });
candidateSchema.index({ connectedBy: 1, source: 1 });
candidateSchema.index({ connectedBy: 1, appliedPosition: 1 });
candidateSchema.index({ connectedBy: 1, jobId: 1 });

candidateSchema.virtual('interviewSummary').get(function interviewSummary() {
  const rounds = this.interviews || [];
  const completed = rounds.filter(
    (r) => r.status === INTERVIEW_ROUND_STATUS.COMPLETED
  ).length;
  const pending = rounds.filter(
    (r) => r.status === INTERVIEW_ROUND_STATUS.SCHEDULED
  ).length;
  const current =
    rounds
      .slice()
      .sort((a, b) => (a.roundNumber || 0) - (b.roundNumber || 0))
      .find((r) => r.status === INTERVIEW_ROUND_STATUS.SCHEDULED) ||
    rounds.slice().sort((a, b) => (b.roundNumber || 0) - (a.roundNumber || 0))[0] ||
    null;

  return {
    totalInterviewRounds: rounds.length,
    completedRounds: completed,
    pendingRounds: pending,
    currentInterviewRound: current
      ? {
          _id: current._id,
          roundNumber: current.roundNumber,
          roundName: current.roundName,
          interviewDate: current.interviewDate,
          interviewerName: current.interviewerName,
          status: current.status,
          result: current.result,
        }
      : null,
  };
});

candidateSchema.set('toJSON', { virtuals: true });
candidateSchema.set('toObject', { virtuals: true });

const Candidate = mongoose.model('Candidate', candidateSchema);

module.exports = Candidate;
module.exports.EXTRACTION_STATUS = EXTRACTION_STATUS;
module.exports.CANDIDATE_STATUS = CANDIDATE_STATUS;
module.exports.CANDIDATE_SOURCE = CANDIDATE_SOURCE;
module.exports.INTERVIEW_RESULT = INTERVIEW_RESULT;
module.exports.INTERVIEW_ROUND_STATUS = INTERVIEW_ROUND_STATUS;
module.exports.REJECTION_REASONS = REJECTION_REASONS;
module.exports.ACTIVITY_TYPES = ACTIVITY_TYPES;
