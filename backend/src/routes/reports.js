import crypto from 'node:crypto';
import express from 'express';
import Joi from 'joi';
import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Message from '../models/Message.js';
import Report from '../models/Report.js';
import Ride from '../models/Ride.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  matchesMimeSignature,
  parseBase64Payload,
  sanitizeFileName,
} from '../utils/binaryPayload.js';
import { serializeMessage } from '../utils/messageSerialization.js';
import { sendReportCreatedEmails } from '../services/notifications.js';

const router = express.Router();
const MAX_REPORT_ATTACHMENTS = 3;
const MAX_REPORT_ATTACHMENT_BYTES = 4 * 1024 * 1024;
const MAX_REPORT_CHAT_MESSAGES = 15;
const ALLOWED_REPORT_ATTACHMENT_MIME_TYPES = new Set(['image/png', 'image/jpeg']);
const REPORT_CHAT_CONTEXT_TYPES = new Set(['booking', 'ride_announcements']);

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
  termsAcceptance: Joi.object({
    accepted: Joi.boolean().valid(true).required(),
    acceptedAt: Joi.date().iso().required(),
    version: Joi.string().trim().min(1).max(64).required(),
    chatDisclosureAccepted: Joi.boolean().default(false),
  }).required(),
  chatContext: Joi.object({
    includeRecentMessages: Joi.boolean().default(false),
    contextType: Joi.string().valid('booking', 'ride_announcements').allow('', null).optional(),
    bookingId: Joi.string().trim().allow('', null).optional(),
    rideId: Joi.string().trim().allow('', null).optional(),
    selectedMessageIds: Joi.array()
      .items(Joi.string().trim().min(1).max(64))
      .max(MAX_REPORT_CHAT_MESSAGES)
      .default([]),
  }).default({ includeRecentMessages: false }),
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

const normalizeObjectId = (value) => {
  const candidate = String(value || '').trim();
  if (!candidate) {
    return null;
  }
  return mongoose.isValidObjectId(candidate) ? candidate : null;
};

const normalizeObjectIdList = (values, maxItems = MAX_REPORT_CHAT_MESSAGES) => {
  if (!Array.isArray(values)) {
    return [];
  }

  const deduped = [];
  const seen = new Set();

  values.forEach((value) => {
    const normalized = normalizeObjectId(value);
    if (!normalized || seen.has(normalized)) {
      return;
    }
    seen.add(normalized);
    deduped.push(normalized);
  });

  return deduped.slice(0, Math.max(0, Number(maxItems) || 0));
};

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const mapSerializedMessageForReport = (message) => {
  const serialized = serializeMessage(message);
  const rawSender = serialized?.sender;
  const senderId = typeof rawSender === 'object'
    ? rawSender?.id || rawSender?._id || null
    : rawSender || null;
  const senderName = typeof rawSender === 'object'
    ? rawSender?.name || 'Partecipante'
    : 'Partecipante';

  return {
    messageId: serialized?._id?.toString?.() || serialized?._id || null,
    type: serialized?.type || 'chat',
    text: String(serialized?.text || ''),
    timestamp: serialized?.timestamp || serialized?.createdAt || null,
    sender: {
      id: senderId,
      name: senderName,
    },
  };
};

const buildBookingChatContextSnapshot = async ({ userId, bookingId, selectedMessageIds = [] }) => {
  const normalizedBookingId = normalizeObjectId(bookingId);
  if (!normalizedBookingId) {
    throw createHttpError(400, 'Contesto chat non valido: bookingId mancante o non valido');
  }

  const booking = await Booking.findById(normalizedBookingId)
    .select('_id ride passengerId driverId from to')
    .lean();

  if (!booking) {
    throw createHttpError(404, 'Prenotazione chat non trovata');
  }

  const isBookingParticipant = (
    String(booking.passengerId) === String(userId)
    || String(booking.driverId) === String(userId)
  );
  if (!isBookingParticipant) {
    throw createHttpError(403, 'Non autorizzato a condividere messaggi di questa prenotazione');
  }

  const selectedObjectIds = normalizeObjectIdList(selectedMessageIds);
  if (Array.isArray(selectedMessageIds) && selectedMessageIds.length > 0 && selectedObjectIds.length === 0) {
    throw createHttpError(400, 'Messaggi selezionati non validi');
  }

  const queryFilter = { booking: booking._id };
  if (selectedObjectIds.length > 0) {
    queryFilter._id = { $in: selectedObjectIds };
  }

  const messages = await Message.find(queryFilter)
    .sort({ timestamp: -1, createdAt: -1 })
    .limit(MAX_REPORT_CHAT_MESSAGES)
    .populate('sender', 'nameEncrypted email');

  if (selectedObjectIds.length > 0) {
    const foundIds = new Set(messages.map(item => String(item?._id || '')));
    const hasMissing = selectedObjectIds.some(item => !foundIds.has(String(item)));
    if (hasMissing) {
      throw createHttpError(400, 'Uno o più messaggi selezionati non appartengono alla chat indicata');
    }
  }

  const normalizedMessages = [...messages]
    .reverse()
    .map((message) => mapSerializedMessageForReport(message));

  return {
    contextType: 'booking',
    bookingId: booking._id.toString(),
    rideId: booking.ride?.toString?.() || booking.ride || null,
    routeLabel: `${booking?.from?.name || 'Partenza'} -> ${booking?.to?.name || 'Destinazione'}`,
    messageCount: normalizedMessages.length,
    selectedMessageIds: selectedObjectIds.length > 0
      ? normalizedMessages.map((item) => item.messageId).filter(Boolean)
      : [],
    messages: normalizedMessages,
  };
};

const buildRideAnnouncementsSnapshot = async ({ userId, rideId, selectedMessageIds = [] }) => {
  const normalizedRideId = normalizeObjectId(rideId);
  if (!normalizedRideId) {
    throw createHttpError(400, 'Contesto avvisi non valido: rideId mancante o non valido');
  }

  const ride = await Ride.findById(normalizedRideId)
    .select('_id driverId from to')
    .lean();

  if (!ride) {
    throw createHttpError(404, 'Viaggio non trovato');
  }

  const isDriver = String(ride.driverId) === String(userId);
  let isPassenger = false;
  if (!isDriver) {
    isPassenger = Boolean(await Booking.exists({
      ride: ride._id,
      passengerId: userId,
      status: { $ne: 'cancelled' },
    }));
  }

  if (!isDriver && !isPassenger) {
    throw createHttpError(403, 'Non autorizzato a condividere avvisi di questo viaggio');
  }

  const selectedObjectIds = normalizeObjectIdList(selectedMessageIds);
  if (Array.isArray(selectedMessageIds) && selectedMessageIds.length > 0 && selectedObjectIds.length === 0) {
    throw createHttpError(400, 'Messaggi selezionati non validi');
  }

  const queryFilter = {
    ride: ride._id,
    booking: null,
    type: 'announcement',
  };
  if (selectedObjectIds.length > 0) {
    queryFilter._id = { $in: selectedObjectIds };
  }

  const messages = await Message.find(queryFilter)
    .sort({ timestamp: -1, createdAt: -1 })
    .limit(MAX_REPORT_CHAT_MESSAGES)
    .populate('sender', 'nameEncrypted email');

  if (selectedObjectIds.length > 0) {
    const foundIds = new Set(messages.map(item => String(item?._id || '')));
    const hasMissing = selectedObjectIds.some(item => !foundIds.has(String(item)));
    if (hasMissing) {
      throw createHttpError(400, 'Uno o più messaggi selezionati non appartengono agli avvisi indicati');
    }
  }

  const normalizedMessages = [...messages]
    .reverse()
    .map((message) => mapSerializedMessageForReport(message));

  return {
    contextType: 'ride_announcements',
    bookingId: null,
    rideId: ride._id.toString(),
    routeLabel: `${ride?.from?.name || 'Partenza'} -> ${ride?.to?.name || 'Destinazione'}`,
    messageCount: normalizedMessages.length,
    selectedMessageIds: selectedObjectIds.length > 0
      ? normalizedMessages.map((item) => item.messageId).filter(Boolean)
      : [],
    messages: normalizedMessages,
  };
};

const buildReportMetadata = async ({ payload, userId }) => {
  const termsAcceptance = payload?.termsAcceptance || {};
  const chatContext = payload?.chatContext || {};
  const acceptedAtRaw = termsAcceptance.acceptedAt || new Date().toISOString();
  const acceptedAt = new Date(acceptedAtRaw);
  const termsVersion = String(termsAcceptance.version || '').trim();
  const includeRecentMessages = Boolean(chatContext.includeRecentMessages);
  const contextType = REPORT_CHAT_CONTEXT_TYPES.has(String(chatContext.contextType || '').trim())
    ? String(chatContext.contextType).trim()
    : 'booking';
  const selectedMessageIds = normalizeObjectIdList(chatContext.selectedMessageIds);
  const chatDisclosureAccepted = Boolean(termsAcceptance.chatDisclosureAccepted);
  const now = Date.now();

  if (!termsVersion) {
    throw createHttpError(400, 'Versione termini segnalazione mancante');
  }
  if (!Number.isFinite(acceptedAt.getTime())) {
    throw createHttpError(400, 'Data accettazione termini non valida');
  }
  if (acceptedAt.getTime() > now + (5 * 60 * 1000)) {
    throw createHttpError(400, 'Data accettazione termini non valida');
  }
  if (includeRecentMessages && !chatDisclosureAccepted) {
    throw createHttpError(
      400,
      'Per condividere i messaggi della chat devi accettare esplicitamente la condivisione'
    );
  }

  const metadata = {
    termsAcceptance: {
      accepted: true,
      acceptedAt,
      version: termsVersion,
      chatDisclosureAccepted,
    },
    chatContext: {
      includedByUser: includeRecentMessages,
      contextType: null,
      bookingId: null,
      rideId: null,
      routeLabel: '',
      messageCount: 0,
      maxMessages: MAX_REPORT_CHAT_MESSAGES,
      selectedMessageIds,
      messages: [],
    },
  };

  if (!includeRecentMessages) {
    return metadata;
  }

  const snapshot = contextType === 'ride_announcements'
    ? await buildRideAnnouncementsSnapshot({
      userId,
      rideId: chatContext.rideId,
      selectedMessageIds,
    })
    : await buildBookingChatContextSnapshot({
      userId,
      bookingId: chatContext.bookingId,
      selectedMessageIds,
    });

  metadata.chatContext = {
    ...metadata.chatContext,
    ...snapshot,
    includedByUser: true,
    maxMessages: MAX_REPORT_CHAT_MESSAGES,
  };

  return metadata;
};

const summarizeReportMetadata = (metadata) => {
  if (!metadata || typeof metadata !== 'object') {
    return null;
  }

  const termsAcceptance = metadata.termsAcceptance || {};
  const chatContext = metadata.chatContext || {};

  return {
    termsAcceptance: {
      acceptedAt: termsAcceptance.acceptedAt || null,
      version: termsAcceptance.version || '',
      chatDisclosureAccepted: Boolean(termsAcceptance.chatDisclosureAccepted),
    },
    chatContext: {
      includedByUser: Boolean(chatContext.includedByUser),
      contextType: chatContext.contextType || null,
      bookingId: chatContext.bookingId || null,
      rideId: chatContext.rideId || null,
      routeLabel: chatContext.routeLabel || '',
      messageCount: Number(chatContext.messageCount || 0),
      maxMessages: Number(chatContext.maxMessages || MAX_REPORT_CHAT_MESSAGES),
      selectedMessagesCount: Array.isArray(chatContext.selectedMessageIds)
        ? chatContext.selectedMessageIds.length
        : 0,
    },
  };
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
      filename: `${order}-${sanitizeFileName(originalFileName, 'allegato')}`,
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
  metadata: summarizeReportMetadata(report.metadata),
});

router.post(
  '/',
  authenticate,
  validate(createReportSchema),
  asyncHandler(async (req, res) => {
    let attachmentMeta = [];
    let emailAttachments = [];
    let reportMetadata = null;
    try {
      const sourceAttachments = Array.isArray(req.body.attachments) ? req.body.attachments : [];
      const prepared = sourceAttachments.map((item, index) => buildReportAttachment(item, index));
      attachmentMeta = prepared.map((item) => item.meta);
      emailAttachments = prepared.map((item) => item.attachment);
    } catch (error) {
      return res.status(400).json({ message: error.message || 'Allegati report non validi' });
    }

    try {
      reportMetadata = await buildReportMetadata({
        payload: req.body,
        userId: req.user._id,
      });
    } catch (error) {
      const statusCode = Number(error?.statusCode || 400);
      return res.status(statusCode).json({ message: error.message || 'Metadati report non validi' });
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
          metadata: reportMetadata,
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
