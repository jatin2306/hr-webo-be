const mongoose = require('mongoose');

const JOB_STATUS = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
};

const jobPostingSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    jobId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    title: { type: String, required: true, trim: true },
    excerpt: { type: String, default: '', trim: true },
    bodyMarkdown: { type: String, default: '' },
    department: { type: String, default: 'engineering', trim: true },
    departmentLabel: { type: String, default: 'Engineering', trim: true },
    team: { type: String, default: '', trim: true },
    location: {
      type: String,
      default: 'Noida (hybrid) · Remote-friendly India',
      trim: true,
    },
    employmentType: { type: String, default: 'FULL_TIME', trim: true },
    typeLabel: { type: String, default: 'Full-time', trim: true },
    experience: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: Object.values(JOB_STATUS),
      default: JOB_STATUS.ACTIVE,
      index: true,
    },
    featured: { type: Boolean, default: false },
    datePosted: { type: Date, default: Date.now },
    validThrough: { type: Date, default: null },
    applyEmail: { type: String, default: 'hr@webologyx.com', trim: true },
    seoTitle: { type: String, default: '', trim: true },
    seoDescription: { type: String, default: '', trim: true },
    keywords: { type: [String], default: [] },
  },
  { timestamps: true }
);

jobPostingSchema.index({ status: 1, datePosted: -1 });

const JobPosting = mongoose.model('JobPosting', jobPostingSchema);

module.exports = JobPosting;
module.exports.JOB_STATUS = JOB_STATUS;
