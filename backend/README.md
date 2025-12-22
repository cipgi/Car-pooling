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
- `GET /auth/me`: restituisce il profilo dell'utente autenticato (Authorization: `Bearer <access_token>`).
