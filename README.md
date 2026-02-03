# Car-Pooling

Monorepo organizzato in `frontend/` (web app React con Expo per il web) e `backend/` (placeholder per i servizi server-side).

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

## Esecuzione
- Avvia il frontend web:
  ```bash
  npm run dev:front
  ```
- Avvia il backend (placeholder, da sostituire con il server reale):
  ```bash
  npm run dev:back
  ```

## Struttura
- `frontend/`: web app React (Expo per il web) con configurazioni e app spostate dalla root.
- `backend/`: cartella pronta per ospitare l'API/server.
- `.nvmrc`, `.tool-versions`: versioni consigliate di Node.

Per i dettagli specifici del frontend consulta `frontend/README.md`. Quando verrà aggiunto il backend, documenta le istruzioni in `backend/README.md`.
