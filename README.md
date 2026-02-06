# Car-Pooling

Monorepo organizzato in `frontend/` (webapp Expo) e `backend/` (API Express + MongoDB).

## Requisiti
- Node.js 18+ (consigliato usare la versione in `.nvmrc` / `.tool-versions`)
- Expo CLI (`npm install -g expo-cli`)
- npm o yarn configurato per lavorare con i workspace

## Setup
1. Allinea la versione di Node (facoltativo ma consigliato):
   ```bash
   nvm use           # oppure `asdf install` se usi asdf
   ```
2. Installa le dipendenze di tutti i workspace dalla root:
   ```bash
   npm install
   ```
3. Prepara il file di configurazione del backend:
   ```bash
   cp backend/.env.example backend/.env
   ```

## Esecuzione
- Avvia la webapp frontend:
  ```bash
  npm run dev:front
  ```
- Avvia il backend API:
  ```bash
  npm run dev:back
  ```

## Configurazione API
Configura l'URL dell'API esponendo `EXPO_PUBLIC_API_URL` (es. in `frontend/.env`). Valore di default: `http://localhost:4000`.

## Struttura
- `frontend/`: progetto Expo per web (configurazioni e app spostate dalla root).
- `backend/`: cartella pronta per ospitare l'API/server.
- `Database/`: schema SQL relazionale di riferimento (`trentingo_schema.sql`) allineato a `docs/db.md`.
- `.nvmrc`, `.tool-versions`: versioni consigliate di Node.

Per i dettagli specifici del frontend consulta `frontend/README.md` e per l'API consulta `backend/README.md`.
