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

setIfMissing('MOCK_MODE', 'false');
setIfMissing('MONGODB_URI', 'mongodb+srv://giorgiopodoleanu_db_user:phTPcOTnsygCelVO@clustercarpooling.dhhla8b.mongodb.net/?appName=ClusterCarPooling');
setIfMissing('JWT_SECRET', crypto.randomBytes(48).toString('hex'), ['', 'changeme']);
setIfMissing('PII_ENCRYPTION_KEY', crypto.randomBytes(32).toString('base64'), ['']);
setIfMissing('OAUTH_REDIRECT_URI', 'http://localhost:4000/auth/oauth/callback');

const keysOrder = [
  'MOCK_MODE',
  'MONGODB_URI',
  'JWT_SECRET',
  'PORT',
  'ACCESS_TOKEN_TTL',
  'REFRESH_TOKEN_DAYS',
  'IDLE_TIMEOUT_MINUTES',
  'EMAIL_VERIFICATION_TTL_HOURS',
  'IDENTITY_VERIFICATION_TTL_MINUTES',
  'EMAIL_VERIFICATION_URL',
  'EMAIL_FROM',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_SECURE',
  'PII_ENCRYPTION_KEY',
  'PII_ENCRYPTION_KEY_ID',
  'PII_ENCRYPTION_PREVIOUS_KEYS',
  'OAUTH_GOOGLE_CLIENT_ID',
  'OAUTH_GOOGLE_CLIENT_SECRET',
  'OAUTH_UNITN_ISSUER',
  'OAUTH_UNITN_CLIENT_ID',
  'OAUTH_UNITN_CLIENT_SECRET',
  'OAUTH_REDIRECT_URI',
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
console.log('Valori impostati automaticamente: MOCK_MODE, MONGODB_URI, JWT_SECRET, PII_ENCRYPTION_KEY, OAUTH_REDIRECT_URI.');
console.log('Da compilare manualmente: OAUTH_GOOGLE_CLIENT_ID e OAUTH_GOOGLE_CLIENT_SECRET.');
