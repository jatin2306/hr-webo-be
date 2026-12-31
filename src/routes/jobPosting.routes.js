const express = require('express');
const { authenticate } = require('../middlewares/auth');
const {
  listJobs,
  getStats,
  getJob,
  createJob,
  updateJob,
  updateStatus,
  deleteJob,
} = require('../controllers/jobPosting.controller');

const router = express.Router();

router.use(authenticate);

router.get('/stats', getStats);
router.get('/', listJobs);
router.post('/', createJob);
router.get('/:id', getJob);
router.patch('/:id', updateJob);
router.patch('/:id/status', updateStatus);
router.delete('/:id', deleteJob);

module.exports = router;
