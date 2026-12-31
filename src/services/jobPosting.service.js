const JobPosting = require('../models/JobPosting');
const { JOB_STATUS } = require('../models/JobPosting');
const careerJobsSeed = require('../data/careerJobs.seed');
const ApiError = require('../utils/ApiError');

const DEPARTMENT_LABELS = {
  engineering: 'Engineering',
  growth: 'Growth',
  sales: 'Sales',
  design: 'Design',
  operations: 'Operations',
};

const TYPE_LABELS = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACTOR: 'Contract',
  INTERN: 'Internship',
};

const toIsoDate = (value) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

const formatDateLabel = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const slugify = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

const normalizeKeywords = (keywords) => {
  if (!keywords) return [];
  if (Array.isArray(keywords)) {
    return keywords.map((item) => String(item).trim()).filter(Boolean);
  }
  return String(keywords)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
};

const toPublicJob = (job) => {
  const department = String(job.department || 'engineering').trim();
  const employmentType = String(job.employmentType || 'FULL_TIME').toUpperCase();
  const date = toIsoDate(job.datePosted || job.createdAt);
  const dateModified = toIsoDate(job.updatedAt || job.datePosted);

  return {
    id: String(job._id),
    slug: job.slug,
    jobId: job.jobId || job.slug,
    title: job.title,
    excerpt: job.excerpt || '',
    team: job.team || DEPARTMENT_LABELS[department] || department,
    department,
    departmentLabel: job.departmentLabel || DEPARTMENT_LABELS[department] || department,
    location: job.location || 'Noida (hybrid) · Remote-friendly India',
    employmentType,
    typeLabel: job.typeLabel || TYPE_LABELS[employmentType] || employmentType,
    experience: job.experience || '',
    date,
    dateLabel: formatDateLabel(job.datePosted || job.createdAt),
    dateModified,
    validThrough: toIsoDate(job.validThrough),
    applyEmail: job.applyEmail || 'hr@webologyx.com',
    featured: Boolean(job.featured),
    keywords: job.keywords || [],
    seoTitle: job.seoTitle || job.title,
    seoDescription: job.seoDescription || job.excerpt || '',
    bodyMarkdown: job.bodyMarkdown || '',
    status: job.status,
    updatedAt: job.updatedAt,
  };
};

const validateJobPayload = (body = {}, { partial = false } = {}) => {
  const title = body.title !== undefined ? String(body.title).trim() : undefined;
  if (!partial && !title) {
    throw new ApiError(400, 'Job title is required');
  }
  if (title !== undefined && !title) {
    throw new ApiError(400, 'Job title is required');
  }

  const slugSource = body.slug || title;
  const slug = slugSource !== undefined ? slugify(slugSource) : undefined;
  if (!partial && !slug) {
    throw new ApiError(400, 'Job slug is required');
  }

  const department = body.department !== undefined
    ? String(body.department).trim().toLowerCase()
    : undefined;
  const employmentType = body.employmentType !== undefined
    ? String(body.employmentType).trim().toUpperCase()
    : undefined;
  const status = body.status !== undefined ? String(body.status).trim().toLowerCase() : undefined;

  if (status && !Object.values(JOB_STATUS).includes(status)) {
    throw new ApiError(400, 'Status must be active or inactive');
  }

  const payload = {};
  if (title !== undefined) payload.title = title;
  if (slug) payload.slug = slug;
  if (body.jobId !== undefined || slug) {
    payload.jobId = String(body.jobId || slug || '').trim() || slug;
  }
  if (body.excerpt !== undefined) payload.excerpt = String(body.excerpt).trim();
  if (body.bodyMarkdown !== undefined) payload.bodyMarkdown = String(body.bodyMarkdown);
  if (department) {
    payload.department = department;
    payload.departmentLabel =
      String(body.departmentLabel || DEPARTMENT_LABELS[department] || department).trim();
  } else if (body.departmentLabel !== undefined) {
    payload.departmentLabel = String(body.departmentLabel).trim();
  }
  if (body.team !== undefined) payload.team = String(body.team).trim();
  if (body.location !== undefined) payload.location = String(body.location).trim();
  if (employmentType) {
    payload.employmentType = employmentType;
    payload.typeLabel = String(body.typeLabel || TYPE_LABELS[employmentType] || employmentType).trim();
  } else if (body.typeLabel !== undefined) {
    payload.typeLabel = String(body.typeLabel).trim();
  }
  if (body.experience !== undefined) payload.experience = String(body.experience).trim();
  if (status) payload.status = status;
  if (body.featured !== undefined) payload.featured = Boolean(body.featured);
  if (body.datePosted !== undefined) payload.datePosted = body.datePosted ? new Date(body.datePosted) : new Date();
  if (body.validThrough !== undefined) {
    payload.validThrough = body.validThrough ? new Date(body.validThrough) : null;
  }
  if (body.applyEmail !== undefined) payload.applyEmail = String(body.applyEmail).trim();
  if (body.seoTitle !== undefined) payload.seoTitle = String(body.seoTitle).trim();
  if (body.seoDescription !== undefined) payload.seoDescription = String(body.seoDescription).trim();
  if (body.keywords !== undefined) payload.keywords = normalizeKeywords(body.keywords);

  return payload;
};

const ensureCareerJobs = async () => {
  const count = await JobPosting.countDocuments();
  if (count > 0) return { seeded: false, count };

  await JobPosting.insertMany(
    careerJobsSeed.map((job) => ({
      ...job,
      status: JOB_STATUS.ACTIVE,
      employmentType: 'FULL_TIME',
      typeLabel: 'Full-time',
      applyEmail: 'hr@webologyx.com',
      datePosted: new Date(job.datePosted),
      validThrough: job.validThrough ? new Date(job.validThrough) : null,
    }))
  );

  return { seeded: true, count: careerJobsSeed.length };
};

const listPublicJobs = async () => {
  const jobs = await JobPosting.find({ status: JOB_STATUS.ACTIVE })
    .sort({ featured: -1, datePosted: -1 })
    .lean();
  return jobs.map(toPublicJob);
};

const getPublicJobBySlug = async (slug) => {
  const job = await JobPosting.findOne({
    slug: String(slug || '').trim().toLowerCase(),
    status: JOB_STATUS.ACTIVE,
  }).lean();
  if (!job) throw new ApiError(404, 'Job not found');
  return toPublicJob(job);
};

const findActiveJob = async (jobId) => {
  const value = String(jobId || '').trim();
  if (!value) return null;
  return JobPosting.findOne({
    status: JOB_STATUS.ACTIVE,
    $or: [{ jobId: value }, { slug: value.toLowerCase() }],
  }).lean();
};

const listJobs = async ({ page = 1, limit = 20, search = '', status = '' } = {}) => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const query = {};

  if (status && status !== 'all') query.status = status;
  if (search && String(search).trim()) {
    const term = String(search).trim();
    query.$or = [
      { title: { $regex: term, $options: 'i' } },
      { slug: { $regex: term, $options: 'i' } },
      { departmentLabel: { $regex: term, $options: 'i' } },
      { team: { $regex: term, $options: 'i' } },
    ];
  }

  const [jobs, total] = await Promise.all([
    JobPosting.find(query)
      .sort({ updatedAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    JobPosting.countDocuments(query),
  ]);

  return {
    jobs: jobs.map(toPublicJob),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
      hasNextPage: safePage * safeLimit < total,
      hasPrevPage: safePage > 1,
    },
  };
};

const getJobStats = async () => {
  const [total, active, inactive] = await Promise.all([
    JobPosting.countDocuments(),
    JobPosting.countDocuments({ status: JOB_STATUS.ACTIVE }),
    JobPosting.countDocuments({ status: JOB_STATUS.INACTIVE }),
  ]);
  return { total, active, inactive };
};

const getJobById = async (id) => {
  const job = await JobPosting.findById(id).lean();
  if (!job) throw new ApiError(404, 'Job not found');
  return toPublicJob(job);
};

const createJob = async (body) => {
  const payload = validateJobPayload(body);
  if (!payload.seoTitle) payload.seoTitle = `${payload.title} Jobs at Webologyx Technologies`;
  if (!payload.seoDescription) payload.seoDescription = payload.excerpt || payload.title;
  if (!payload.datePosted) payload.datePosted = new Date();
  if (!payload.status) payload.status = JOB_STATUS.ACTIVE;

  try {
    const job = await JobPosting.create(payload);
    return toPublicJob(job.toObject());
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(409, 'A job with this slug or job ID already exists');
    }
    throw error;
  }
};

const updateJob = async (id, body) => {
  const payload = validateJobPayload(body, { partial: true });
  try {
    const job = await JobPosting.findByIdAndUpdate(id, payload, {
      new: true,
      runValidators: true,
    }).lean();
    if (!job) throw new ApiError(404, 'Job not found');
    return toPublicJob(job);
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(409, 'A job with this slug or job ID already exists');
    }
    throw error;
  }
};

const updateJobStatus = async (id, status) => {
  return updateJob(id, { status });
};

const deleteJob = async (id) => {
  const job = await JobPosting.findByIdAndDelete(id).lean();
  if (!job) throw new ApiError(404, 'Job not found');
  return { id: String(job._id), slug: job.slug };
};

module.exports = {
  ensureCareerJobs,
  listPublicJobs,
  getPublicJobBySlug,
  findActiveJob,
  listJobs,
  getJobStats,
  getJobById,
  createJob,
  updateJob,
  updateJobStatus,
  deleteJob,
  toPublicJob,
};
