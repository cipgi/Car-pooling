# Car-Pooling

Interfaccia mobile React Native per car pooling creata con Expo SDK 51.

## Requisiti
- Node.js 18+
- Expo CLI (`npm install -g expo-cli`)
- Ambiente Android/iOS configurato per creare un dev client nativo (Android Studio / Xcode)

## Perché non usare Expo Go
Questo progetto è configurato per funzionare **solo tramite Expo** con un dev client personalizzato. L'app non è supportata in Expo Go perché richiede un build nativo tramite `expo-dev-client`.

## Installazione
1. Installa le dipendenze:
   ```bash
   npm install
   ```
2. Genera un dev client ed esegui l'app su dispositivo/emulatore:
   ```bash
   npm run android   # build + install dev client Android
   npm run ios       # build + install dev client iOS
   ```
3. Avvia Metro in modalità dev-client (necessario per i client generati):
   ```bash
   npm start
   ```
4. Per la versione web:
   ```bash
   npm run web
   ```

## Script disponibili
- `npm start`: avvia Metro in modalità dev-client (non compatibile con Expo Go).
- `npm run android`: compila e installa un dev client Android.
- `npm run ios`: compila e installa un dev client iOS.
- `npm run web`: avvia il server web.

## Struttura del progetto
- `App.js`: schermate e navigazione a tab stile mock.
- `src/data/mockData.js`: dati statici usati dall'interfaccia.
- `app.json`: configurazione Expo con plugin `expo-dev-client`.
- `docs/`: note architetturali.
