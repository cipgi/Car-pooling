import crypto from 'node:crypto';
import express from 'express';
import Joi from 'joi';
import Report from '../models/Report.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendReportCreatedEmails } from '../services/notifications.js';

const router = express.Router();
const MAX_REPORT_ATTACHMENTS = 3;
const MAX_REPORT_ATTACHMENT_BYTES = 4 * 1024 * 1024;
const ALLOWED_REPORT_ATTACHMENT_MIME_TYPES = new Set(['image/png', 'image/jpeg']);

const createReportSchema = Joi.object({
  subject: Joi.string().trim().min(1).max(200).required(),
  reportType: Joi.string()
    .valid('report bug', 'report profilo', 'report viaggio', 'report pagamento', 'altro')
    .required(),
  description: Joi.string().trim().min(1).max(4000).required(),
  attachments: Joi.array()
    .items(
      Joi.object({
        originalFileName: Joi.string().trim().min(1).max(255).required(),
        mimeType: Joi.string().valid('image/png', 'image/jpeg').required(),
        sizeBytes: Joi.number().integer().min(1).max(MAX_REPORT_ATTACHMENT_BYTES).required(),
        base64Data: Joi.string().trim().min(1).required(),
      })
    )
    .max(MAX_REPORT_ATTACHMENTS)
    .default([]),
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

const parseBase64Payload = (rawValue) => {
  if (typeof rawValue !== 'string') {
    return null;
  }

  const trimmed = rawValue.trim();
  if (!trimmed) {
    return null;
  }

  const payload = trimmed.startsWith('data:')
    ? trimmed.slice(trimmed.indexOf(',') + 1)
    : trimmed;
  const normalized = payload.replace(/\s+/g, '');

  if (!normalized || normalized.length % 4 === 1) {
    return null;
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(normalized)) {
    return null;
  }

  try {
    const decoded = Buffer.from(normalized, 'base64');
    return decoded.length ? decoded : null;
  } catch (_error) {
    return null;
  }
};

const hasPngSignature = (buffer) => {
  if (buffer.length < 8) {
    return false;
  }
  const expected = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return expected.every((value, index) => buffer[index] === value);
};

const hasJpegSignature = (buffer) => (
  buffer.length >= 3
  && buffer[0] === 0xff
  && buffer[1] === 0xd8
  && buffer[2] === 0xff
);

const matchesMimeSignature = (mimeType, buffer) => {
  if (mimeType === 'image/png') {
    return hasPngSignature(buffer);
  }
  if (mimeType === 'image/jpeg') {
    return hasJpegSignature(buffer);
  }
  return false;
};

const sanitizeFileName = (value) => {
  if (!value) {
    return 'allegato';
  }
  return String(value).replace(/[^a-zA-Z0-9._-]/g, '_');
};

const buildReportAttachment = (rawAttachment, index) => {
  const order = index + 1;
  const originalFileName = String(rawAttachment?.originalFileName || '').trim();
  const mimeType = String(rawAttachment?.mimeType || '').trim().toLowerCase();
  const declaredSize = Number(rawAttachment?.sizeBytes);
  const rawBase64 = rawAttachment?.base64Data;

  if (!originalFileName || !mimeType || !rawBase64 || !Number.isFinite(declaredSize)) {
    throw new Error(`Allegato ${order}: dati mancanti o non validi`);
  }
  if (!ALLOWED_REPORT_ATTACHMENT_MIME_TYPES.has(mimeType)) {
    throw new Error(`Allegato ${order}: formato non supportato (usa solo PNG o JPEG)`);
  }
  if (declaredSize <= 0) {
    throw new Error(`Allegato ${order}: dimensione non valida`);
  }
  if (declaredSize > MAX_REPORT_ATTACHMENT_BYTES) {
    throw new Error(`Allegato ${order}: dimensione massima consentita 4 MB`);
  }

  const binary = parseBase64Payload(rawBase64);
  if (!binary) {
    throw new Error(`Allegato ${order}: contenuto base64 non valido`);
  }
  if (binary.length !== declaredSize) {
    throw new Error(`Allegato ${order}: dimensione dichiarata non coerente`);
  }
  if (!matchesMimeSignature(mimeType, binary)) {
    throw new Error(`Allegato ${order}: il file non rispetta il formato dichiarato`);
  }

  return {
    meta: {
      originalFileName,
      mimeType,
      sizeBytes: declaredSize,
    },
    attachment: {
      filename: `${order}-${sanitizeFileName(originalFileName)}`,
      content: binary,
      contentType: mimeType,
    },
  };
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
  attachments: Array.isArray(report.attachments)
    ? report.attachments.map((item, index) => ({
        id: `${report._id?.toString?.() || report.id || 'report'}-att-${index + 1}`,
        originalFileName: item.originalFileName,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
      }))
    : [],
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
    let attachmentMeta = [];
    let emailAttachments = [];
    try {
      const sourceAttachments = Array.isArray(req.body.attachments) ? req.body.attachments : [];
      const prepared = sourceAttachments.map((item, index) => buildReportAttachment(item, index));
      attachmentMeta = prepared.map((item) => item.meta);
      emailAttachments = prepared.map((item) => item.attachment);
    } catch (error) {
      return res.status(400).json({ message: error.message || 'Allegati report non validi' });
    }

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
          attachments: attachmentMeta,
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

    void sendReportCreatedEmails({ report: createdReport, attachments: emailAttachments }).catch((error) => {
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
