# Backend

Server Express con autenticazione JWT e persistenza su MongoDB.

> **Modalità mock**
> Per consentire al frontend di funzionare senza database o servizi esterni, il server espone di default degli endpoint mock che restituiscono dati statici/in-memory. La modalità è attiva salvo impostare `MOCK_MODE=false`.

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
2. Installa le dipendenze del workspace dalla root del monorepo:
   ```bash
   npm install
   ```

## Avvio
- Ambiente di sviluppo con reload automatico:
  ```bash
  npm run dev --workspace backend
  ```
- Avvio in produzione:
  ```bash
  npm run start --workspace backend
  ```

## Endpoint
- `POST /auth/register`: registra un nuovo utente (email, password, nome opzionale) e restituisce access/refresh token.
- `POST /auth/login`: login con email e password, restituisce access/refresh token.
- `POST /auth/refresh`: rigenera i token usando un refresh token valido.
- `POST /auth/logout`: revoca la sessione corrente o quella associata a un refresh token.
- `GET /auth/me`: restituisce il profilo dell'utente autenticato (Authorization: `Bearer <access_token>`).
- `GET /auth/oauth/google`: avvia il flusso OAuth/OIDC con Google.
- `GET /auth/oauth/unitn`: avvia il flusso OAuth/OIDC con UniTrento.
- `GET /auth/oauth/callback`: callback OAuth/OIDC per completare il login.
- `POST /rides`: crea una corsa (ruolo `driver`).
- `GET /rides?from&to&date`: ricerca corse disponibili.
- `POST /rides/:id/book`: prenota una corsa (ruolo `passenger`).
- `GET /bookings/mine`: elenca le prenotazioni dell'utente autenticato (ruolo `passenger`).
- `PATCH /bookings/:id/status`: aggiorna lo stato di una prenotazione (ruolo `driver`).

La documentazione OpenAPI è disponibile all'endpoint `/docs`.
