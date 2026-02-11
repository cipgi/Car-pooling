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

export async function sendReportCreatedEmails({ report }) {
  const tasks = [];
  const supportEmail = process.env.SUPPORT_EMAIL;
  const reportType = report.reportType || 'altro';
  const subject = report.subject || 'Nessun oggetto';

  if (report.senderEmail) {
    tasks.push(
      sendEmail({
        to: report.senderEmail,
        subject: `Ticket ${report.ticketId} ricevuto`,
        text: `Ciao ${report.senderName || 'Utente'}, abbiamo ricevuto la tua segnalazione.\nTicket: ${report.ticketId}\nTipo: ${reportType}\nOggetto: ${subject}\nTi aggiorneremo appena possibile.`,
        html: `<p>Ciao ${report.senderName || 'Utente'},</p><p>abbiamo ricevuto la tua segnalazione.</p><ul><li><strong>Ticket:</strong> ${report.ticketId}</li><li><strong>Tipo:</strong> ${reportType}</li><li><strong>Oggetto:</strong> ${subject}</li></ul><p>Ti aggiorneremo appena possibile.</p>`,
      })
    );
  }

  if (supportEmail) {
    tasks.push(
      sendEmail({
        to: supportEmail,
        subject: `Nuovo ticket ${report.ticketId}`,
        text: `Nuovo ticket ricevuto.\nTicket: ${report.ticketId}\nUtente: ${report.senderName} <${report.senderEmail}>\nTipo: ${reportType}\nOggetto: ${subject}\nDescrizione:\n${report.description}`,
        html: `<p>Nuovo ticket ricevuto.</p><ul><li><strong>Ticket:</strong> ${report.ticketId}</li><li><strong>Utente:</strong> ${report.senderName} &lt;${report.senderEmail}&gt;</li><li><strong>Tipo:</strong> ${reportType}</li><li><strong>Oggetto:</strong> ${subject}</li></ul><p><strong>Descrizione</strong></p><p>${report.description}</p>`,
      })
    );
  }

  if (tasks.length === 0) {
    return;
  }

  await Promise.all(tasks);
}
