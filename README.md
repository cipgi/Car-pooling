# Car-Pooling

Monorepo organizzato in `frontend/` (app mobile Expo) e `backend/` (placeholder per i servizi server-side).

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

   - ciao mamma

## Esecuzione
- Avvia il frontend Expo:
  ```bash
  npm run dev:front
  ```
- Avvia il backend (placeholder, da sostituire con il server reale):
  ```bash
  npm run dev:back
  ```


## Dev client Expo (Android/iOS)
1. Configura l'URL dell'API esponendo `EXPO_PUBLIC_API_URL` (es. in `frontend/.env`) verso il backend raggiungibile dal dispositivo/emulatore. Valore di default: `http://localhost:4000`.
2. Costruisci e installa il dev client:
   ```bash
   npm run android --workspace frontend   # dev client Android
   npm run ios --workspace frontend       # dev client iOS
   ```
3. Avvia Metro in modalità dev-client:
   ```bash
   npm run start --workspace frontend
   ```

## Struttura
- `frontend/`: progetto Expo React Native (configurazioni e app spostate dalla root).
- `backend/`: cartella pronta per ospitare l'API/server.
- `.nvmrc`, `.tool-versions`: versioni consigliate di Node.

Per i dettagli specifici del frontend consulta `frontend/README.md`. Quando verrà aggiunto il backend, documenta le istruzioni in `backend/README.md`.
