# Backend

API Express per la piattaforma di car pooling con MongoDB, JWT e documentazione OpenAPI.

## Setup

1. Configura le variabili d'ambiente (crea un file `.env` nella cartella `backend/` se necessario):
   ```bash
   MONGODB_URI=mongodb://127.0.0.1:27017/carpooling
   JWT_SECRET=super-secret
   PORT=4000
   ```
2. Installa le dipendenze del workspace dalla root del monorepo:
   ```bash
   npm install --workspace backend
   ```

## Comandi
- `npm run dev --workspace backend`: avvia il server Express.
- `npm start --workspace backend`: avvia il server in modalità production.

## Struttura
- `src/app.js`: inizializzazione di Express, middleware, router e Swagger UI su `/api/docs`.
- `src/server.js`: bootstrap dell'app e connessione a MongoDB.
- `src/config/db.js`: connessione Mongoose.
- `src/middleware/`: middleware di autenticazione JWT e gestione errori centralizzata.
- `src/models/`: modelli Mongoose (User, Trip, RideRequest, Message, Reward).
- `src/routes/`: router modulari per autenticazione, viaggi, richieste, messaggi e reward.
- `src/docs/openapi.js`: definizione dello schema OpenAPI 3.
