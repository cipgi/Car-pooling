import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const backendDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const envPath = path.join(backendDir, '.env');
const examplePath = path.join(backendDir, '.env.example');

if (!fs.existsSync(examplePath)) {
  throw new Error('File .env.example non trovato');
}

const base = fs.existsSync(envPath)
  ? fs.readFileSync(envPath, 'utf8')
  : fs.readFileSync(examplePath, 'utf8');

const lines = base.split(/\r?\n/);
const values = new Map();

for (const line of lines) {
  if (!line || line.startsWith('#') || !line.includes('=')) {
    continue;
  }
  const [key, ...rest] = line.split('=');
  values.set(key.trim(), rest.join('='));
}

function setIfMissing(key, nextValue, empties = ['']) {
  if (!values.has(key) || empties.includes(values.get(key))) {
    values.set(key, nextValue);
  }
}

// Non hardcodare credenziali nel sorgente: prendile da env, altrimenti lascia un placeholder da compilare.
setIfMissing(
  'MONGODB_URI',
  process.env.MONGODB_URI ||
    'mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?appName=<app>',
  ['', 'mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?appName=<app>']
);
setIfMissing('JWT_SECRET', crypto.randomBytes(48).toString('hex'), ['', 'changeme']);
setIfMissing('PII_ENCRYPTION_KEY', crypto.randomBytes(32).toString('base64'), ['']);
setIfMissing('OAUTH_REDIRECT_URI', 'http://localhost:4000/auth/oauth/callback');

const keysOrder = [
  'MONGODB_URI',
  'JWT_SECRET',
  'PORT',
  'ACCESS_TOKEN_TTL',
  'REFRESH_TOKEN_DAYS',
  'IDLE_TIMEOUT_MINUTES',
  'PII_ENCRYPTION_KEY',
  'PII_ENCRYPTION_KEY_ID',
  'PII_ENCRYPTION_PREVIOUS_KEYS',
  'OAUTH_GOOGLE_CLIENT_ID',
  'OAUTH_GOOGLE_CLIENT_SECRET',
  'OAUTH_UNITN_ISSUER',
  'OAUTH_UNITN_CLIENT_ID',
  'OAUTH_UNITN_CLIENT_SECRET',
  'OAUTH_REDIRECT_URI',
  'GOOGLE_PLACES_API_KEY',
];

const out = [
  '# Generato automaticamente con `npm run setup:auth --workspace backend`.',
  '# Completa almeno OAUTH_GOOGLE_CLIENT_ID e OAUTH_GOOGLE_CLIENT_SECRET prima del login OAuth.',
  '',
  ...keysOrder.map((key) => `${key}=${values.get(key) ?? ''}`),
  '',
].join('\n');

fs.writeFileSync(envPath, out, 'utf8');

console.log(`File .env aggiornato: ${envPath}`);
console.log('Valori impostati automaticamente: JWT_SECRET, PII_ENCRYPTION_KEY, OAUTH_REDIRECT_URI.');
console.log('MONGODB_URI: preso da process.env.MONGODB_URI se presente, altrimenti placeholder da compilare.');
console.log('Da compilare manualmente: MONGODB_URI (se non in env) e credenziali OAuth (Google e, se usato, UniTrento).');
