import { sendEmail } from '../utils/email.js';

function formatRideTime(value) {
  const date = new Date(value);
  return new Intl.DateTimeFormat('it-IT', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function formatEuro(value) {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
  }).format(value);
}

function fullRouteLabel({ from, to }) {
  return `${from} -> ${to}`;
}

function safeName(user) {
  return user?.name || user?.email || 'Utente';
}

function formatReportDateTime(value) {
  const date = new Date(value || Date.now());
  if (Number.isNaN(date.getTime())) {
    return 'Data non disponibile';
  }

  return new Intl.DateTimeFormat('it-IT', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function sendBookingCreatedEmails({ booking, ride, passenger, driver }) {
  const tasks = [];
  const routeLabel = fullRouteLabel(ride);
  const rideTime = formatRideTime(ride.time);
  const totalPrice = formatEuro(booking.price);

  if (passenger?.email) {
    tasks.push(
      sendEmail({
        to: passenger.email,
        subject: 'Prenotazione inviata',
        text: `Ciao ${safeName(passenger)}, la tua richiesta di prenotazione e stata inviata.\nPercorso: ${routeLabel}\nPartenza: ${rideTime}\nPosti richiesti: ${booking.seats}\nTotale: ${totalPrice}\nStato: ${booking.status}`,
        html: `<p>Ciao ${safeName(passenger)},</p><p>la tua richiesta di prenotazione e stata inviata.</p><ul><li><strong>Percorso:</strong> ${routeLabel}</li><li><strong>Partenza:</strong> ${rideTime}</li><li><strong>Posti richiesti:</strong> ${booking.seats}</li><li><strong>Totale:</strong> ${totalPrice}</li><li><strong>Stato:</strong> ${booking.status}</li></ul>`,
      })
    );
  }

  if (driver?.email) {
    tasks.push(
      sendEmail({
        to: driver.email,
        subject: 'Nuova richiesta di prenotazione',
        text: `Ciao ${safeName(driver)}, hai ricevuto una nuova richiesta di prenotazione.\nPasseggero: ${safeName(passenger)}\nPercorso: ${routeLabel}\nPartenza: ${rideTime}\nPosti richiesti: ${booking.seats}`,
        html: `<p>Ciao ${safeName(driver)},</p><p>hai ricevuto una nuova richiesta di prenotazione.</p><ul><li><strong>Passeggero:</strong> ${safeName(passenger)}</li><li><strong>Percorso:</strong> ${routeLabel}</li><li><strong>Partenza:</strong> ${rideTime}</li><li><strong>Posti richiesti:</strong> ${booking.seats}</li></ul>`,
      })
    );
  }

  if (tasks.length === 0) {
    return;
  }

  await Promise.all(tasks);
}

export async function sendBookingStatusUpdatedEmail({ booking, ride, passenger }) {
  if (!passenger?.email) {
    return;
  }

  const routeLabel = fullRouteLabel(ride);
  const rideTime = formatRideTime(ride.time);
  const totalPrice = formatEuro(booking.price);
  const statusLabel = booking.status === 'confirmed' ? 'confermata' : 'annullata';

  await sendEmail({
    to: passenger.email,
    subject: `Prenotazione ${statusLabel}`,
    text: `Ciao ${safeName(passenger)}, la tua prenotazione e stata ${statusLabel}.\nPercorso: ${routeLabel}\nPartenza: ${rideTime}\nPosti: ${booking.seats}\nTotale: ${totalPrice}`,
    html: `<p>Ciao ${safeName(passenger)},</p><p>la tua prenotazione e stata <strong>${statusLabel}</strong>.</p><ul><li><strong>Percorso:</strong> ${routeLabel}</li><li><strong>Partenza:</strong> ${rideTime}</li><li><strong>Posti:</strong> ${booking.seats}</li><li><strong>Totale:</strong> ${totalPrice}</li></ul>`,
  });
}

export async function sendSpecialRequestRejectedEmail({ booking, ride, passenger, reason }) {
  if (!passenger?.email) {
    return;
  }

  const routeLabel = fullRouteLabel(ride);
  const rideTime = formatRideTime(ride.time);
  const totalPrice = formatEuro(booking.price);
  const safeReason = String(reason || '').trim() || 'Nessuna motivazione fornita.';
  const safeReasonHtml = escapeHtml(safeReason);

  await sendEmail({
    to: passenger.email,
    subject: 'Richiesta speciale rifiutata',
    text: `Ciao ${safeName(passenger)}, la tua richiesta speciale e stata rifiutata dall'autista.\nMotivazione: ${safeReason}\nPercorso: ${routeLabel}\nPartenza: ${rideTime}\nPosti: ${booking.seats}\nTotale: ${totalPrice}\nLa prenotazione e stata annullata.`,
    html: `<p>Ciao ${safeName(passenger)},</p><p>la tua richiesta speciale e stata <strong>rifiutata</strong> dall'autista.</p><ul><li><strong>Motivazione:</strong> ${safeReasonHtml}</li><li><strong>Percorso:</strong> ${routeLabel}</li><li><strong>Partenza:</strong> ${rideTime}</li><li><strong>Posti:</strong> ${booking.seats}</li><li><strong>Totale:</strong> ${totalPrice}</li></ul><p>La prenotazione e stata annullata.</p>`,
  });
}

export async function sendReportCreatedEmails({ report, attachments = [] }) {
  const tasks = [];
  const supportEmail = process.env.SUPPORT_EMAIL || 'trentingo.unitn@gmail.com';
  const reportType = report.reportType || 'altro';
  const subject = report.subject || 'Nessun oggetto';
  const description = report.description || '';
  const ticketId = report.ticketId || 'N/A';
  const senderName = report.senderName || 'Utente';
  const senderEmail = report.senderEmail || 'Email non disponibile';
  const createdAt = formatReportDateTime(report.createdAt);
  const reportMetadata = report?.metadata && typeof report.metadata === 'object'
    ? report.metadata
    : {};
  const termsAcceptance = reportMetadata?.termsAcceptance || {};
  const chatContext = reportMetadata?.chatContext || {};
  const chatMessages = Array.isArray(chatContext.messages)
    ? chatContext.messages.slice(0, 15)
    : [];
  const chatMessageCount = Number(chatContext.messageCount || chatMessages.length || 0);
  const chatIncluded = Boolean(chatContext.includedByUser);
  const chatContextType = chatContext.contextType || 'n/d';
  const chatRouteLabel = chatContext.routeLabel || '-';
  const termsVersion = String(termsAcceptance.version || 'n/d');
  const termsAcceptedAt = formatReportDateTime(termsAcceptance.acceptedAt);
  const chatDisclosureAccepted = Boolean(termsAcceptance.chatDisclosureAccepted);
  const safeDescriptionHtml = escapeHtml(description);
  const safeSenderNameHtml = escapeHtml(senderName);
  const safeSenderEmailHtml = escapeHtml(senderEmail);
  const safeReportTypeHtml = escapeHtml(reportType);
  const safeSubjectHtml = escapeHtml(subject);
  const safeCreatedAtHtml = escapeHtml(createdAt);
  const safeTermsVersionHtml = escapeHtml(termsVersion);
  const safeTermsAcceptedAtHtml = escapeHtml(termsAcceptedAt);
  const safeChatContextTypeHtml = escapeHtml(chatContextType);
  const safeChatRouteLabelHtml = escapeHtml(chatRouteLabel);
  const chatIncludedLabel = chatIncluded ? 'SI' : 'NO';
  const chatDisclosureLabel = chatDisclosureAccepted ? 'SI' : 'NO';
  const messagePreviewLines = chatMessages.map((item, index) => {
    const senderLabel = String(item?.sender?.name || 'Partecipante').trim() || 'Partecipante';
    const timestampLabel = formatReportDateTime(item?.timestamp);
    const rawText = String(item?.text || '').replace(/\s+/g, ' ').trim();
    const compactText = rawText.length > 400 ? `${rawText.slice(0, 397)}...` : rawText;
    return `${index + 1}. [${timestampLabel}] ${senderLabel}: ${compactText || '(messaggio vuoto)'}`;
  });
  const messagePreviewHtmlItems = chatMessages.map((item, index) => {
    const senderLabel = String(item?.sender?.name || 'Partecipante').trim() || 'Partecipante';
    const timestampLabel = formatReportDateTime(item?.timestamp);
    const rawText = String(item?.text || '').replace(/\s+/g, ' ').trim();
    const compactText = rawText.length > 400 ? `${rawText.slice(0, 397)}...` : rawText;
    const safeSenderLabelHtml = escapeHtml(senderLabel);
    const safeTimestampLabelHtml = escapeHtml(timestampLabel);
    const safeMessageTextHtml = escapeHtml(compactText || '(messaggio vuoto)');

    return `<li><p><strong>${index + 1}. ${safeSenderLabelHtml}</strong> <em>(${safeTimestampLabelHtml})</em></p><p>${safeMessageTextHtml}</p></li>`;
  });
  const supportSubject = `[${ticketId}] ${reportType} - ${subject} (da ${senderName})`;

  if (report.senderEmail) {
    tasks.push(
      sendEmail({
        to: report.senderEmail,
        subject: `Ticket ${ticketId} ricevuto`,
        text: `Ciao ${senderName}, abbiamo ricevuto la tua segnalazione.\nTicket: ${ticketId}\nTipo: ${reportType}\nOggetto: ${subject}\nDescrizione:\n${description}\n\nTermini segnalazione accettati:\n- Versione: ${termsVersion}\n- Data: ${termsAcceptedAt}\n- Consenso condivisione chat: ${chatDisclosureLabel}\n- Condivisione messaggi chat: ${chatIncludedLabel}\n\nTi aggiorneremo appena possibile.`,
        html: `<p>Ciao ${safeSenderNameHtml},</p><p>abbiamo ricevuto la tua segnalazione.</p><ul><li><strong>Ticket:</strong> ${ticketId}</li><li><strong>Tipo:</strong> ${safeReportTypeHtml}</li><li><strong>Oggetto:</strong> ${safeSubjectHtml}</li></ul><p><strong>Descrizione</strong></p><p>${safeDescriptionHtml}</p><p><strong>Termini segnalazione</strong></p><ul><li><strong>Versione:</strong> ${safeTermsVersionHtml}</li><li><strong>Data accettazione:</strong> ${safeTermsAcceptedAtHtml}</li><li><strong>Consenso condivisione chat:</strong> ${chatDisclosureLabel}</li><li><strong>Condivisione messaggi chat:</strong> ${chatIncludedLabel}</li></ul><p>Ti aggiorneremo appena possibile.</p>`,
      })
    );
  }

  if (supportEmail) {
    const messagesPreviewText = messagePreviewLines.length > 0
      ? messagePreviewLines.join('\n')
      : 'Nessun messaggio condiviso.';
    const messagesPreviewHtml = messagePreviewHtmlItems.length > 0
      ? `<ol>${messagePreviewHtmlItems.join('')}</ol>`
      : '<p>Nessun messaggio condiviso.</p>';

    tasks.push(
      sendEmail({
        to: supportEmail,
        subject: supportSubject,
        text: `Ticket: ${ticketId}\nTipo: ${reportType}\nOggetto: ${subject}\nAutore: ${senderName} <${senderEmail}>\nCreato il: ${createdAt}\n\nDescrizione:\n${description}\n\nTermini segnalazione:\n- Versione: ${termsVersion}\n- Data accettazione: ${termsAcceptedAt}\n- Consenso condivisione chat: ${chatDisclosureLabel}\n\nContesto chat condiviso: ${chatIncludedLabel}\n- Tipo contesto: ${chatContextType}\n- Tratta: ${chatRouteLabel}\n- Messaggi condivisi: ${chatMessageCount}\n\nEstratto messaggi condivisi:\n${messagesPreviewText}`,
        html: `<p><strong>Ticket:</strong> ${ticketId}</p><p><strong>Tipo:</strong> ${safeReportTypeHtml}</p><p><strong>Oggetto:</strong> ${safeSubjectHtml}</p><p><strong>Autore:</strong> ${safeSenderNameHtml} &lt;${safeSenderEmailHtml}&gt;</p><p><strong>Creato il:</strong> ${safeCreatedAtHtml}</p><p><strong>Descrizione</strong></p><p>${safeDescriptionHtml}</p><p><strong>Termini segnalazione</strong></p><ul><li><strong>Versione:</strong> ${safeTermsVersionHtml}</li><li><strong>Data accettazione:</strong> ${safeTermsAcceptedAtHtml}</li><li><strong>Consenso condivisione chat:</strong> ${chatDisclosureLabel}</li></ul><p><strong>Contesto chat condiviso:</strong> ${chatIncludedLabel}</p><ul><li><strong>Tipo contesto:</strong> ${safeChatContextTypeHtml}</li><li><strong>Tratta:</strong> ${safeChatRouteLabelHtml}</li><li><strong>Messaggi condivisi:</strong> ${chatMessageCount}</li></ul><p><strong>Estratto messaggi condivisi</strong></p>${messagesPreviewHtml}`,
        attachments,
      })
    );
  }

  if (tasks.length === 0) {
    return;
  }

  await Promise.all(tasks);
}

export async function sendProfileThanksEmail({ to }) {
  if (!to) {
    return;
  }

  await sendEmail({
    to,
    subject: 'Messaggio da TrentinGO',
    text: 'grazie per star usando la nostra web app!',
    html: '<p>grazie per star usando la nostra web app!</p>',
  });
}

export async function sendWelcomeEmail({ to, name }) {
  if (!to) {
    return;
  }

  const recipientName = name || 'Utente';
  const subject = 'Hai appena fatto una scelta intelligente!';
  const text = `Ciao ${recipientName},

che bello averti con noi 💚

TrentinGO nasce da un'idea semplice: muoversi insieme è meglio che muoversi da soli.

Meno traffico.
Meno stress.
Meno emissioni.
Più persone che si aiutano.

Che tu voglia offrire un passaggio o trovarne uno, qui puoi farlo in modo facile e naturale, entrando in una community fatta di studenti che condividono gli stessi spostamenti ogni giorno.

Ogni viaggio condiviso non è solo uno spostamento:
è un piccolo contributo a una Trento più sostenibile.

E sì, più viaggi fai, più vieni premiato ;)
Con il nostro sistema Rewards puoi salire di livello e ottenere vantaggi man mano che contribuisci alla community.

Grazie per essere parte del cambiamento!

A presto,
Il team TrentinGO`;
  const html = `<p>Ciao ${recipientName},</p>
<p>che bello averti con noi 💚</p>
<p>TrentinGO nasce da un'idea semplice: muoversi insieme è meglio che muoversi da soli.</p>
<p>Meno traffico.<br />Meno stress.<br />Meno emissioni.<br />Più persone che si aiutano.</p>
<p>Che tu voglia offrire un passaggio o trovarne uno, qui puoi farlo in modo facile e naturale, entrando in una community fatta di studenti che condividono gli stessi spostamenti ogni giorno.</p>
<p>Ogni viaggio condiviso non è solo uno spostamento:<br />è un piccolo contributo a una Trento più sostenibile.</p>
<p>E sì, più viaggi fai, più vieni premiato ;)<br />Con il nostro sistema Rewards puoi salire di livello e ottenere vantaggi man mano che contribuisci alla community.</p>
<p>Grazie per essere parte del cambiamento!</p>
<p>A presto,<br />Il team TrentinGO</p>`;

  await sendEmail({
    to,
    subject,
    text,
    html,
  });
}

export async function sendRequestedTripMatchEmail({ requestedTrip, ride, requester }) {
  if (!requester?.email) {
    return;
  }

  const fromLabel = requestedTrip?.from?.name || ride?.from?.name || 'Partenza';
  const toLabel = requestedTrip?.to?.name || ride?.to?.name || 'Destinazione';
  const routeLabel = fullRouteLabel({ from: fromLabel, to: toLabel });
  const rideTime = formatRideTime(ride?.time);
  const driverName = ride?.driver || 'Autista';
  const seats = Number(requestedTrip?.seats || 1);
  const luggage = Number(requestedTrip?.luggage || 0);

  await sendEmail({
    to: requester.email,
    subject: 'Nuovo viaggio disponibile per la tua richiesta',
    text: `Ciao ${safeName(requester)}, e disponibile un viaggio che corrisponde alla tua richiesta.\nAutista: ${driverName}\nPercorso: ${routeLabel}\nPartenza: ${rideTime}\nPosti richiesti: ${seats}\nValigie richieste: ${luggage}`,
    html: `<p>Ciao ${safeName(requester)},</p><p>e disponibile un viaggio che corrisponde alla tua richiesta.</p><ul><li><strong>Autista:</strong> ${driverName}</li><li><strong>Percorso:</strong> ${routeLabel}</li><li><strong>Partenza:</strong> ${rideTime}</li><li><strong>Posti richiesti:</strong> ${seats}</li><li><strong>Valigie richieste:</strong> ${luggage}</li></ul>`,
  });
}

export async function sendRideUpdatedEmailToPassenger({ passenger, rideBefore, rideAfter }) {
  if (!passenger?.email) {
    return;
  }

  const oldRouteLabel = fullRouteLabel({
    from: rideBefore?.from?.name || 'Partenza',
    to: rideBefore?.to?.name || 'Destinazione',
  });
  const newRouteLabel = fullRouteLabel({
    from: rideAfter?.from?.name || 'Partenza',
    to: rideAfter?.to?.name || 'Destinazione',
  });

  const oldRideTime = formatRideTime(rideBefore?.time);
  const newRideTime = formatRideTime(rideAfter?.time);

  await sendEmail({
    to: passenger.email,
    subject: 'Aggiornamento tratta prenotata',
    text: `Ciao ${safeName(passenger)}, il tuo autista ha modificato una tratta che hai prenotato.\nPrima: ${oldRouteLabel} - ${oldRideTime}\nOra: ${newRouteLabel} - ${newRideTime}\nControlla i dettagli aggiornati in app.`,
    html: `<p>Ciao ${safeName(passenger)},</p><p>il tuo autista ha modificato una tratta che hai prenotato.</p><ul><li><strong>Prima:</strong> ${oldRouteLabel} - ${oldRideTime}</li><li><strong>Ora:</strong> ${newRouteLabel} - ${newRideTime}</li></ul><p>Controlla i dettagli aggiornati in app.</p>`,
  });
}

export async function sendRideCancelledEmailToPassenger({ passenger, ride }) {
  if (!passenger?.email) {
    return;
  }

  const routeLabel = fullRouteLabel({
    from: ride?.from?.name || 'Partenza',
    to: ride?.to?.name || 'Destinazione',
  });
  const rideTime = formatRideTime(ride?.time);

  await sendEmail({
    to: passenger.email,
    subject: 'Tratta annullata',
    text: `Ciao ${safeName(passenger)}, la tratta che avevi prenotato e stata annullata dall'autista.\nPercorso: ${routeLabel}\nPartenza prevista: ${rideTime}\nLa tua prenotazione e stata aggiornata come annullata.`,
    html: `<p>Ciao ${safeName(passenger)},</p><p>la tratta che avevi prenotato e stata annullata dall'autista.</p><ul><li><strong>Percorso:</strong> ${routeLabel}</li><li><strong>Partenza prevista:</strong> ${rideTime}</li></ul><p>La tua prenotazione e stata aggiornata come <strong>annullata</strong>.</p>`,
  });
}
