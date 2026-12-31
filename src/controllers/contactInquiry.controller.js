const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const contactInquiryService = require('../services/contactInquiry.service');

const submitInquiry = asyncHandler(async (req, res) => {
  const result = await contactInquiryService.submitContactInquiry({
    body: req.body || {},
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  });

  res
    .status(201)
    .json(new ApiResponse(201, result, result.message || 'Inquiry submitted'));
});

const listInquiries = asyncHandler(async (req, res) => {
  const result = await contactInquiryService.listContactInquiries(req.query);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Contact inquiries retrieved successfully'));
});

const getStats = asyncHandler(async (req, res) => {
  const stats = await contactInquiryService.getContactInquiryStats();
  res
    .status(200)
    .json(new ApiResponse(200, stats, 'Contact inquiry stats retrieved successfully'));
});

const getInquiry = asyncHandler(async (req, res) => {
  const inquiry = await contactInquiryService.getContactInquiryById(req.params.id);
  res
    .status(200)
    .json(new ApiResponse(200, { inquiry }, 'Contact inquiry retrieved successfully'));
});

const updateStatus = asyncHandler(async (req, res) => {
  const inquiry = await contactInquiryService.updateContactInquiryStatus(
    req.params.id,
    req.body?.status
  );
  res
    .status(200)
    .json(new ApiResponse(200, { inquiry }, 'Contact inquiry updated successfully'));
});

const addNote = asyncHandler(async (req, res) => {
  const inquiry = await contactInquiryService.addContactInquiryNote(
    req.params.id,
    req.body?.note || req.body?.text
  );
  res
    .status(200)
    .json(new ApiResponse(200, { inquiry }, 'Note added successfully'));
});

const deleteInquiry = asyncHandler(async (req, res) => {
  await contactInquiryService.deleteContactInquiry(req.params.id);
  res
    .status(200)
    .json(new ApiResponse(200, { deleted: true }, 'Contact inquiry deleted successfully'));
});

module.exports = {
  submitInquiry,
  listInquiries,
  getStats,
  getInquiry,
  updateStatus,
  addNote,
  deleteInquiry,
};
