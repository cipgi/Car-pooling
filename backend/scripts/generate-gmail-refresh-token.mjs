import http from 'http';
import https from 'https';
import crypto from 'crypto';
import { URL, URLSearchParams } from 'url';

/**
 * Genera un nuovo GMAIL_API_REFRESH_TOKEN per l'invio email via Gmail API.
 *
 * Uso:
 *   GMAIL_API_CLIENT_ID=xxx GMAIL_API_CLIENT_SECRET=yyy \
 *     node scripts/generate-gmail-refresh-token.mjs
 *
 * Oppure passando i valori come argomenti:
 *   node scripts/generate-gmail-refresh-token.mjs <CLIENT_ID> <CLIENT_SECRET>
 *
 * Prerequisito: nella Google Cloud Console, nel client OAuth usato, aggiungi
 * questo redirect URI tra gli "Authorized redirect URIs":
 *   http://localhost:53682/oauth2callback
 */

const PORT = Number(process.env.OAUTH_HELPER_PORT || 53682);
const REDIRECT_URI = `http://localhost:${PORT}/oauth2callback`;
const SCOPE = 'https://www.googleapis.com/auth/gmail.send';

const clientId = process.argv[2] || process.env.GMAIL_API_CLIENT_ID;
const clientSecret = process.argv[3] || process.env.GMAIL_API_CLIENT_SECRET;

if (!clientId || !clientSecret) {
  console.error(
    '\n❌ Mancano le credenziali.\n' +
      '   Imposta GMAIL_API_CLIENT_ID e GMAIL_API_CLIENT_SECRET (env o argomenti).\n'
  );
  process.exit(1);
}

// state anti-CSRF: verifichiamo che il code torni dalla nostra stessa richiesta
const state = crypto.randomBytes(16).toString('hex');

function buildAuthUrl() {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline', // necessario per ricevere un refresh_token
    prompt: 'consent', // forza il rilascio di un NUOVO refresh_token
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

function exchangeCodeForTokens(code) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: REDIRECT_URI,
      grant_type: 'authorization_code',
    }).toString();

    const req = https.request(
      {
        method: 'POST',
        hostname: 'oauth2.googleapis.com',
        path: '/token',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(parsed);
            } else {
              reject(new Error(`${res.statusCode} ${data}`));
            }
          } catch (err) {
            reject(new Error(`Risposta non valida: ${data}`));
          }
        });
      }
    );

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname !== '/oauth2callback') {
    res.writeHead(404).end('Not found');
    return;
  }

  const error = url.searchParams.get('error');
  if (error) {
    res.writeHead(400).end(`Errore OAuth: ${error}`);
    console.error(`\n❌ Google ha restituito un errore: ${error}\n`);
    server.close();
    process.exit(1);
  }

  const code = url.searchParams.get('code');
  const returnedState = url.searchParams.get('state');

  if (returnedState !== state) {
    res.writeHead(400).end('State non valido (possibile CSRF). Riprova.');
    return;
  }

  if (!code) {
    res.writeHead(400).end('Nessun code ricevuto.');
    return;
  }

  try {
    const tokens = await exchangeCodeForTokens(code);

    if (!tokens.refresh_token) {
      res
        .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        .end(
          '<h2>Nessun refresh_token ricevuto</h2>' +
            '<p>Revoca l\'accesso dell\'app dall\'account Google e riprova, ' +
            'oppure assicurati che lo script usi prompt=consent.</p>'
        );
      console.error(
        '\n⚠️  Google non ha restituito un refresh_token.\n' +
          '   Vai su https://myaccount.google.com/permissions, rimuovi l\'accesso\n' +
          '   dell\'app, poi riesegui lo script.\n'
      );
      server.close();
      process.exit(1);
    }

    res
      .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      .end(
        '<h2>✅ Fatto!</h2><p>Refresh token generato. ' +
          'Torna al terminale e copialo nel file .env.</p>'
      );

    console.log('\n✅ Refresh token generato con successo.\n');
    console.log('Aggiorna backend/.env (o .env.local) con:\n');
    console.log(`GMAIL_API_REFRESH_TOKEN=${tokens.refresh_token}\n`);
    if (tokens.scope) console.log(`Scope concessi: ${tokens.scope}`);
    console.log(
      '\nPoi riavvia il backend:\n  pm2 restart <nome-processo> --update-env\n'
    );

    server.close();
    process.exit(0);
  } catch (err) {
    res.writeHead(500).end(`Errore nello scambio del code: ${err.message}`);
    console.error(`\n❌ Scambio code→token fallito:\n${err.message}\n`);
    server.close();
    process.exit(1);
  }
});

server.listen(PORT, () => {
  console.log('\n=== Generazione GMAIL_API_REFRESH_TOKEN ===\n');
  console.log(
    `1. Assicurati che questo redirect URI sia autorizzato nel client OAuth:\n   ${REDIRECT_URI}\n`
  );
  console.log(
    '2. Apri questo URL nel browser e accedi con trentingo.unitn@gmail.com:\n'
  );
  console.log(`   ${buildAuthUrl()}\n`);
  console.log('In attesa del callback da Google...\n');
});
