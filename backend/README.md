# Backend

Server Express con autenticazione JWT e persistenza su MongoDB.

## Requisiti
- Node.js 18+
- MongoDB accessibile via URI

## Configurazione
1. Copia `.env.example` in `.env` e aggiorna i valori:
   ```bash
   cp .env.example .env
   ```
   - `MONGODB_URI`: stringa di connessione MongoDB
   - `JWT_SECRET`: secret usato per firmare i token
   - `PORT`: porta su cui esporre il server (opzionale, default 4000)
   - `EMAIL_ENABLED`: abilita/disabilita l'invio email applicativo
   - `EMAIL_PROVIDER`: `smtp` (default) oppure `gmail_api`
   - `EMAIL_FROM`: mittente email (es. `Car Pooling <no-reply@tuodominio.it>`)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`: configurazione SMTP provider
   - `GMAIL_API_CLIENT_ID`, `GMAIL_API_CLIENT_SECRET`, `GMAIL_API_REFRESH_TOKEN`, `GMAIL_API_USER_ID`: credenziali OAuth2 Gmail API (solo se `EMAIL_PROVIDER=gmail_api`)
   - `SUPPORT_EMAIL`: casella interna per notifiche ticket (opzionale)
   - `PII_ENCRYPTION_KEY`: chiave base64 da 32 byte per cifrare dati sensibili (AES-256-GCM)
   - `PII_ENCRYPTION_KEY_ID`: identificativo della chiave attiva (usato per la rotazione)
   - `PII_ENCRYPTION_PREVIOUS_KEYS`: lista `keyId:base64` separata da virgole per decifrare dati storici
   - `GOOGLE_PLACES_API_KEY`: chiave Google Maps Platform (Places + Geocoding + Routes: distanza/durata e stima pedaggi)
   - Opzionale ma consigliato: metti i segreti locali in `backend/.env.local` (sovrascrive `.env` in sviluppo)
2. Installa le dipendenze del workspace dalla root del monorepo:
   ```bash
   npm install
   ```
3. (Consigliato) genera una configurazione locale pronta per JWT + MongoDB:
   ```bash
   npm run setup:auth --workspace backend
   ```
   Questo comando crea/aggiorna `backend/.env` con:
   - `MONGODB_URI` locale
   - `JWT_SECRET` casuale
   - `PII_ENCRYPTION_KEY` casuale
   - `OAUTH_REDIRECT_URI` locale

   Dovrai compilare manualmente le credenziali OAuth (`OAUTH_GOOGLE_CLIENT_ID`, `OAUTH_GOOGLE_CLIENT_SECRET`, e se usi UniTrento anche `OAUTH_UNITN_*`).

## Avvio
- Avvia MongoDB locale (Docker):
  ```bash
  docker compose -f backend/docker-compose.yml up -d
  ```
- Ambiente di sviluppo con reload automatico:
  ```bash
  npm run dev --workspace backend
  ```
- Avvio in produzione:
  ```bash
  npm run start --workspace backend
  ```

## Endpoint
- `GET /auth/oauth/google`: avvia il flusso OAuth/OIDC con Google (solo email UniTrento).
- `GET /auth/oauth/unitn`: avvia il flusso OAuth/OIDC con UniTrento (solo email UniTrento).
- `GET /auth/oauth/callback`: callback OAuth/OIDC per completare il login e creare la sessione JWT.
- `POST /auth/refresh`: rigenera i token usando un refresh token valido.
- `POST /auth/logout`: revoca la sessione corrente o quella associata a un refresh token.
- `GET /auth/me`: restituisce il profilo dell'utente autenticato (Authorization: `Bearer <access_token>`).
- `POST /rides`: crea una corsa (campi principali + `luggage`, calcolo prezzo automatico con fee servizio). Non sono supportate soste/tratte intermedie.
- `PATCH /rides/:id`: modifica una corsa (partenza/destinazione/orario/capienza) solo fino a 2 ore prima della partenza.
- `DELETE /rides/:id`: cancella una corsa solo fino a 2 ore prima della partenza.
- `GET /rides?from&to&date&seats&luggage`: ricerca corse disponibili filtrando anche posti/valigie richiesti.
- `GET /rides/public/:rideId`: link pubblico dettagli corsa.
- `GET /rides/places/autocomplete?input`: suggerimenti indirizzi da Google Places.
- `POST /rides/:id/book`: prenota una corsa (`seats`, `luggage`, `specialRequest` opzionale).
- `GET /bookings/mine`: elenca le prenotazioni dell'utente autenticato (ruolo `passenger`).
- `POST /bookings/:bookingId/special-request/driver-decision`: il driver accetta/rifiuta/propone sovrapprezzo per richieste speciali.
- `POST /bookings/:bookingId/special-request/passenger-response`: il passeggero accetta/rifiuta il sovrapprezzo.
- `PATCH /bookings/:id/status`: aggiorna lo stato di una prenotazione (ruolo `driver`).
- `POST /reviews`: crea una recensione post-viaggio (ruolo `passenger`).
- `GET /reviews/driver/:driverId`: elenco recensioni pubbliche di un driver.
- `GET /reviews/mine`: recensioni inviate/ricevute dell'utente autenticato.
- `POST /reviews/:id/flag`: segnala una recensione.
- `PATCH /reviews/:id/moderation`: modera una recensione (ruolo `admin`).
- `GET /rewards`: restituisce i premi configurati su MongoDB (collection `rewards`).

La documentazione OpenAPI è disponibile all'endpoint `/docs`.

## Note su cifratura e auditing
- I campi PII (es. nome, matricola) sono cifrati applicativamente con AES-256-GCM.
- Il contenuto dei messaggi chat/avvisi è cifrato a riposo con AES-256-GCM (campo `textEncrypted`), con `text` persistito come placeholder.
- Per cifrare lo storico messaggi già presente, esegui:
  ```bash
  npm run migrate:message-encryption --workspace backend
  ```
- Per ruotare le chiavi, imposta una nuova `PII_ENCRYPTION_KEY` e sposta la precedente in `PII_ENCRYPTION_PREVIOUS_KEYS`.
- Per audit e tracciabilità, conserva log sicuri degli eventi di rotazione e verifica che tutte le chiavi storiche rimangano disponibili finché i dati cifrati non vengono ricifrati.

## Mailing e notifiche
- Eventi con email integrate:
  - creazione prenotazione (`POST /rides/:rideId/book`)
  - aggiornamento stato prenotazione (`PATCH /bookings/:bookingId/status`)
  - modifica corsa da parte dell'autista (`PATCH /rides/:id`) con avviso ai passeggeri prenotati
  - cancellazione corsa da parte dell'autista (`DELETE /rides/:id`) con avviso ai passeggeri prenotati
  - apertura ticket/segnalazione (`POST /reports`)
- In ambiente locale puoi lasciare `EMAIL_ENABLED=false` per evitare invii reali.
- Provider disponibili:
  - `EMAIL_PROVIDER=smtp`: invio tramite SMTP (Nodemailer)
  - `EMAIL_PROVIDER=gmail_api`: invio tramite Gmail API (`users.messages.send`)
- In produzione:
  1. usa un provider SMTP transazionale (es. SendGrid, Mailgun, Resend SMTP, Postmark),
  2. configura SPF, DKIM e DMARC sul dominio mittente,
  3. imposta `EMAIL_FROM` su un dominio verificato,
  4. monitora i bounce e i rate limit dal pannello del provider.

### Setup rapido Gmail API
1. In Google Cloud Console crea/seleziona un progetto.
2. Abilita la Gmail API.
3. Configura OAuth consent screen.
4. Crea OAuth Client ID (Web application).
5. Ottieni un refresh token con scope `https://www.googleapis.com/auth/gmail.send`.
6. Imposta nel backend:
   - `EMAIL_ENABLED=true`
   - `EMAIL_PROVIDER=gmail_api`
   - `EMAIL_FROM=<mittente>`
   - `GMAIL_API_CLIENT_ID=<...>`
   - `GMAIL_API_CLIENT_SECRET=<...>`
   - `GMAIL_API_REFRESH_TOKEN=<...>`
   - `GMAIL_API_USER_ID=me` (o email del sender)
