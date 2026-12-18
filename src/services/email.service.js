const mongoose = require('mongoose');
const Email = require('../models/Email');
const GmailAccount = require('../models/GmailAccount');
const ApiError = require('../utils/ApiError');

/**
 * List emails for an admin with pagination and filters.
 */
const listEmails = async (adminId, query = {}) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { connectedBy: adminId };

  if (query.gmailAccountId) {
    if (!mongoose.Types.ObjectId.isValid(query.gmailAccountId)) {
      throw new ApiError(400, 'Invalid gmailAccountId');
    }

    const owned = await GmailAccount.exists({
      _id: query.gmailAccountId,
      connectedBy: adminId,
    });

    if (!owned) {
      throw new ApiError(404, 'Gmail account not found');
    }

    filter.gmailAccount = query.gmailAccountId;
  }

  if (query.search) {
    filter.$text = { $search: String(query.search).trim() };
  }

  if (query.from) {
    const fromDate = new Date(query.from);
    if (Number.isNaN(fromDate.getTime())) {
      throw new ApiError(400, 'Invalid from date');
    }
    filter.receivedAt = { ...(filter.receivedAt || {}), $gte: fromDate };
  }

  if (query.to) {
    const toDate = new Date(query.to);
    if (Number.isNaN(toDate.getTime())) {
      throw new ApiError(400, 'Invalid to date');
    }
    filter.receivedAt = { ...(filter.receivedAt || {}), $lte: toDate };
  }

  if (query.hasAttachments === 'true' || query.hasAttachments === true) {
    filter.hasAttachments = true;
  } else if (
    query.hasAttachments === 'false' ||
    query.hasAttachments === false
  ) {
    filter.hasAttachments = false;
  }

  if (query.isRead === 'true' || query.isRead === true) {
    filter.isRead = true;
  } else if (query.isRead === 'false' || query.isRead === false) {
    filter.isRead = false;
  }

  if (query.processingStatus) {
    filter.processingStatus = query.processingStatus;
  }

  if (query.category) {
    filter.category = query.category;
  }

  const [emails, total] = await Promise.all([
    Email.find(filter)
      .sort({ receivedAt: -1 })
      .skip(skip)
      .limit(limit)
      .select('-bodyHtml')
      .populate('gmailAccount', 'email connectionStatus')
      .lean(),
    Email.countDocuments(filter),
  ]);

  return {
    emails,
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
 * Get a single email owned by the admin.
 */
const getEmailById = async (adminId, emailId) => {
  if (!mongoose.Types.ObjectId.isValid(emailId)) {
    throw new ApiError(400, 'Invalid email ID');
  }

  const email = await Email.findOne({
    _id: emailId,
    connectedBy: adminId,
  })
    .populate('gmailAccount', 'email connectionStatus')
    .lean();

  if (!email) {
    throw new ApiError(404, 'Email not found');
  }

  return email;
};

/**
 * Aggregate classification / inbox stats for the admin dashboard.
 * Categories other than `pending` stay at 0 until classification is implemented.
 */
const getClassificationStats = async (adminId) => {
  // Apply rule-based classification to pending emails before counting
  try {
    const {
      classifyPendingEmails,
    } = require('./emailClassify.service');
    await classifyPendingEmails({ adminId });
  } catch {
    // non-fatal for stats endpoint
  }

  const [total, hasAttachments, unread, byCategory] = await Promise.all([
    Email.countDocuments({ connectedBy: adminId }),
    Email.countDocuments({ connectedBy: adminId, hasAttachments: true }),
    Email.countDocuments({ connectedBy: adminId, isRead: false }),
    Email.aggregate([
      { $match: { connectedBy: adminId } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]),
  ]);

  const categoryCounts = {
    pending: 0,
    candidate_application: 0,
    sales_lead: 0,
    business_enquiry: 0,
  };

  for (const row of byCategory) {
    if (row._id && Object.prototype.hasOwnProperty.call(categoryCounts, row._id)) {
      categoryCounts[row._id] = row.count;
    }
  }

  return {
    total,
    unread,
    hasAttachments,
    categories: categoryCounts,
    classificationEnabled: true,
  };
};

/**
 * Get attachments metadata for an email.
 */
const getEmailAttachments = async (adminId, emailId) => {
  if (!mongoose.Types.ObjectId.isValid(emailId)) {
    throw new ApiError(400, 'Invalid email ID');
  }

  const email = await Email.findOne({
    _id: emailId,
    connectedBy: adminId,
  })
    .select('subject hasAttachments attachments gmailMessageId gmailAccount')
    .lean();

  if (!email) {
    throw new ApiError(404, 'Email not found');
  }

  return {
    emailId: email._id,
    subject: email.subject,
    hasAttachments: email.hasAttachments,
    attachments: email.attachments || [],
  };
};

module.exports = {
  listEmails,
  getEmailById,
  getEmailAttachments,
  getClassificationStats,
};
