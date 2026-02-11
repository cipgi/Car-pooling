import crypto from 'node:crypto';
import express from 'express';
import Joi from 'joi';
import Report from '../models/Report.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendReportCreatedEmails } from '../services/notifications.js';

const router = express.Router();

const createReportSchema = Joi.object({
  subject: Joi.string().trim().min(1).max(200).required(),
  reportType: Joi.string()
    .valid('report bug', 'report profilo', 'report viaggio', 'report pagamento', 'altro')
    .required(),
  description: Joi.string().trim().min(1).max(4000).required(),
});

const reportStatusSchema = Joi.object({
  status: Joi.string().valid('inviata', 'letta', 'chiusa').required(),
  note: Joi.string().trim().max(500).allow('').optional(),
});

const createTicketId = () => {
  const datePrefix = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TKT-${datePrefix}-${suffix}`;
};

const toReportDto = (report) => ({
  id: report._id?.toString(),
  ticketId: report.ticketId,
  sender: {
    id: report.senderId?._id?.toString?.() || report.senderId?.toString?.() || report.senderId,
    name: report.senderName,
    email: report.senderEmail,
  },
  description: report.description,
  subject: report.subject || '',
  reportType: report.reportType || 'altro',
  status: report.status,
  createdAt: report.createdAt,
  updatedAt: report.updatedAt,
  statusHistory: Array.isArray(report.statusHistory)
    ? report.statusHistory.map((entry) => ({
        status: entry.status,
        changedAt: entry.changedAt,
        changedBy: entry.changedBy?._id?.toString?.() || entry.changedBy?.toString?.() || entry.changedBy,
        note: entry.note || '',
      }))
    : [],
});

router.post(
  '/',
  authenticate,
  validate(createReportSchema),
  asyncHandler(async (req, res) => {
    let createdReport = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        createdReport = await Report.create({
          ticketId: createTicketId(),
          senderId: req.user._id,
          senderName: req.user.name || req.user.email || 'Utente',
          senderEmail: req.user.email,
          subject: req.body.subject,
          reportType: req.body.reportType,
          description: req.body.description,
          status: 'inviata',
          statusHistory: [
            {
              status: 'inviata',
              changedAt: new Date(),
              changedBy: req.user._id,
              note: 'Segnalazione inviata dall utente',
            },
          ],
          source: 'app',
        });
        break;
      } catch (error) {
        if (error?.code === 11000 && error?.keyPattern?.ticketId) {
          continue;
        }
        throw error;
      }
    }

    if (!createdReport) {
      return res.status(500).json({ message: 'Impossibile generare un ticket univoco' });
    }

    void sendReportCreatedEmails({ report: createdReport }).catch((error) => {
      console.error('Invio email ticket fallito', {
        ticketId: createdReport.ticketId,
        error: error.message,
      });
    });

    return res.status(201).json({ report: toReportDto(createdReport) });
  })
);

router.get(
  '/mine',
  authenticate,
  asyncHandler(async (req, res) => {
    const reports = await Report.find({ senderId: req.user._id }).sort({ createdAt: -1 });
    return res.json({ reports: reports.map(toReportDto) });
  })
);

router.patch(
  '/:reportId/status',
  authenticate,
  validate(reportStatusSchema),
  asyncHandler(async (req, res) => {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ message: 'Solo gli amministratori possono aggiornare lo stato del ticket' });
    }

    const report = await Report.findById(req.params.reportId);

    if (!report) {
      return res.status(404).json({ message: 'Report non trovato' });
    }

    report.status = req.body.status;
    report.statusHistory = [
      {
        status: req.body.status,
        changedAt: new Date(),
        changedBy: req.user._id,
        note: req.body.note || 'Stato aggiornato da amministratore',
      },
      ...(report.statusHistory || []),
    ];

    await report.save();

    return res.json({ report: toReportDto(report) });
  })
);

export default router;
