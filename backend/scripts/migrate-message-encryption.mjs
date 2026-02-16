import mongoose from 'mongoose';
import { MONGODB_URI } from '../src/config.js';
import Message from '../src/models/Message.js';
import {
  ENCRYPTED_MESSAGE_PLACEHOLDER,
  decryptMessageText,
  encryptMessageText,
} from '../src/utils/messageCrypto.js';

async function migrate() {
  await mongoose.connect(MONGODB_URI);
  console.log('Connessione a MongoDB riuscita');

  const filter = {
    $or: [
      { textEncrypted: { $exists: false } },
      { textEncrypted: null },
      { 'textEncrypted.value': { $exists: false } },
      { 'textEncrypted.value': null },
      { text: { $ne: ENCRYPTED_MESSAGE_PLACEHOLDER } },
    ],
  };

  const messages = await Message.find(filter).cursor();
  let scanned = 0;
  let updated = 0;
  let skipped = 0;

  for await (const message of messages) {
    scanned += 1;
    const plainText = decryptMessageText(message.textEncrypted, message.text);

    if (!plainText) {
      skipped += 1;
      continue;
    }

    const encrypted = encryptMessageText(plainText);
    if (!encrypted) {
      skipped += 1;
      continue;
    }

    message.textEncrypted = encrypted;
    message.text = ENCRYPTED_MESSAGE_PLACEHOLDER;
    await message.save();
    updated += 1;
  }

  console.log(`Migrazione completata. Scansionati: ${scanned}, aggiornati: ${updated}, saltati: ${skipped}`);
  await mongoose.disconnect();
}

migrate().catch(async (error) => {
  console.error('Errore migrazione cifratura messaggi', error);
  try {
    await mongoose.disconnect();
  } catch (_error) {
    // ignore
  }
  process.exit(1);
});
