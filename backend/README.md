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
   - `PII_ENCRYPTION_KEY`: chiave base64 da 32 byte per cifrare dati sensibili (AES-256-GCM)
   - `PII_ENCRYPTION_KEY_ID`: identificativo della chiave attiva (usato per la rotazione)
   - `PII_ENCRYPTION_PREVIOUS_KEYS`: lista `keyId:base64` separata da virgole per decifrare dati storici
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
- `POST /rides`: crea una corsa (ruolo `driver`).
- `GET /rides?from&to&date`: ricerca corse disponibili.
- `POST /rides/:id/book`: prenota una corsa (ruolo `passenger`).
- `GET /bookings/mine`: elenca le prenotazioni dell'utente autenticato (ruolo `passenger`).
- `PATCH /bookings/:id/status`: aggiorna lo stato di una prenotazione (ruolo `driver`).
- `GET /rewards`: restituisce i premi configurati su MongoDB (collection `rewards`).

La documentazione OpenAPI è disponibile all'endpoint `/docs`.

## Note su cifratura e auditing
- I campi PII (es. nome, matricola) sono cifrati applicativamente con AES-256-GCM.
- Per ruotare le chiavi, imposta una nuova `PII_ENCRYPTION_KEY` e sposta la precedente in `PII_ENCRYPTION_PREVIOUS_KEYS`.
- Per audit e tracciabilità, conserva log sicuri degli eventi di rotazione e verifica che tutte le chiavi storiche rimangano disponibili finché i dati cifrati non vengono ricifrati.
