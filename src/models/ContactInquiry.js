const mongoose = require('mongoose');

const CONTACT_INQUIRY_STATUS = {
  NEW: 'new',
  READ: 'read',
  ARCHIVED: 'archived',
};

const CONTACT_PROJECT_TYPES = [
  'SaaS Apps',
  'AI Solutions',
  'E-commerce',
  'IoT',
  'QA Testing',
  'General Inquiry',
];

const contactInquirySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 160,
    },
    projectType: {
      type: String,
      required: true,
      trim: true,
      enum: CONTACT_PROJECT_TYPES,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4000,
    },
    source: {
      type: String,
      default: 'website',
      trim: true,
    },
    status: {
      type: String,
      enum: Object.values(CONTACT_INQUIRY_STATUS),
      default: CONTACT_INQUIRY_STATUS.NEW,
      index: true,
    },
    emailSent: {
      type: Boolean,
      default: false,
    },
    emailError: {
      type: String,
      default: '',
      trim: true,
    },
    ipAddress: {
      type: String,
      default: '',
      trim: true,
    },
    userAgent: {
      type: String,
      default: '',
      trim: true,
      maxlength: 400,
    },
    notes: {
      type: [
        {
          text: { type: String, required: true, trim: true, maxlength: 2000 },
          createdAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    sourceEmailId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Email',
      default: null,
      index: true,
    },
    gmailMessageId: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
  },
  { timestamps: true }
);

contactInquirySchema.index({ createdAt: -1 });
contactInquirySchema.index({ email: 1, createdAt: -1 });

const ContactInquiry = mongoose.model('ContactInquiry', contactInquirySchema);

module.exports = ContactInquiry;
module.exports.CONTACT_INQUIRY_STATUS = CONTACT_INQUIRY_STATUS;
module.exports.CONTACT_PROJECT_TYPES = CONTACT_PROJECT_TYPES;
