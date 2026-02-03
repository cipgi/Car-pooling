# Car-Pooling frontend

Interfaccia web per car pooling creata con Expo SDK 51.

## Requisiti
- Node.js 18+
- Expo CLI (`npm install -g expo-cli`)

## Installazione
Dalla root del repository installa le dipendenze del workspace:
```bash
npm install
```

## Esecuzione
- Avvia la webapp:
  ```bash
  npm run start --workspace frontend
  ```

## Script disponibili
- `npm run start --workspace frontend`: avvia il server web.

## Struttura del progetto
- `App.js`: schermate e navigazione a tab stile mock.
- `src/data/mockData.js`: dati statici usati dall'interfaccia.
- `app.json`: configurazione Expo per web.
- `docs/`: note architetturali.
