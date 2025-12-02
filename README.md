# Car-Pooling

Setup rapido per eseguire l'app in modalità **development** con Expo.

## Prerequisiti
- Node.js 18+
- npm
- CLI Expo installata localmente (`npm install -g expo-cli`) opzionale se preferisci usare `npx`.

## Installazione dipendenze
1. Installa i pacchetti del progetto:
   ```bash
   npm install
   ```

## Avvio in modalità development
1. Avvia il server Metro con il client di sviluppo:
   ```bash
   npx expo start --dev-client
   ```
2. Costruisci un development build con EAS (Android o iOS):
   ```bash
   npx eas build --profile development --platform android
   npx eas build --profile development --platform ios
   ```
   Il profilo `development` è configurato in `eas.json` per generare un client di sviluppo distribuito internamente.
