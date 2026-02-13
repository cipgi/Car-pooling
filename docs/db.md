# Database TrentinGO – specifica relazionale

> Documento di riferimento per una modellazione **relazionale** del DB TrentinGO. La piattaforma resta coerente con l’architettura generale (API REST, JWT, persistenza DB) e con i requisiti funzionali RF1–RF23 descritti nel documento di progetto.【F:docs/architettura.md†L1-L6】【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L122】

## 1. Obiettivi e scope del DB
- Centralizzare utenti, corse, prenotazioni, recensioni, reward, notifiche e audit in tabelle relazionali con vincoli di integrità (PK/FK) per garantire coerenza dei dati in TrentinGO.【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L122】
- Allineare la gestione PII, verifica identità e audit alle indicazioni backend (cifratura AES-256-GCM e rotazione chiavi).【F:backend/README.md†L21-L31】【F:backend/README.md†L60-L63】
- Supportare query efficienti per ricerca corse, prenotazioni utente e login (vedi indici).【F:backend/README.md†L41-L55】

## 2. Tabelle principali (campi, chiavi, relazioni)
> Tipi indicativi: `uuid`/`bigint` per PK, `varchar`, `text`, `timestamp`, `numeric`, `boolean`. La scelta finale dipende dal DB relazionale adottato.

### 2.1 `users`
**Scopo:** profili utenti, autenticazione Google OAuth 2.0, gestione account e profilo base (RF1–RF3, RF8, RF11, RF12).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L105】

**Campi essenziali**
| Campo | Tipo | Vincoli | Note |
| --- | --- | --- | --- |
| `id` | uuid | PK | |
| `email` | varchar | UNIQUE, NOT NULL | login |
| `google_subject` | varchar | UNIQUE, NOT NULL | subject OAuth 2.0 Google |
| `first_name_enc` | text | NOT NULL | PII cifrata |
| `last_name_enc` | text | NOT NULL | PII cifrata |
| `age` | int | NULL | età dichiarata |
| `profile_photo_url` | text | NULL | URL immagine profilo |
| `phone_enc` | text | NULL | PII cifrata |
| `role` | varchar | NOT NULL | `passenger`/`driver`/`admin` (default `passenger`) |
| `is_driver` | boolean | NOT NULL | default `false` |
| `verification_status` | varchar | NULL | **da definire** |
| `verification_provider` | varchar | NULL | `google` (solo OAuth 2.0) |
| `verification_at` | timestamp | NULL | |
| `rewards_level` | varchar | NOT NULL | `bronze`/`silver`/`gold` |
| `created_at` | timestamp | NOT NULL | |
| `updated_at` | timestamp | NOT NULL | |

**Relazioni**
- 1:N con `rides` (utente autista).
- 1:N con `bookings` (utente passeggero).
- 1:N con `reviews` (autore e destinatario).
- 1:N con `auth_tokens`, `notifications`, `audit_logs`.
- 1:1 opzionale con `driver_profiles` (diventa autista).

**Esempio riga**
```sql
INSERT INTO users (id, email, google_subject, first_name_enc, last_name_enc, age, profile_photo_url, phone_enc, role, is_driver, verification_provider, rewards_level, created_at, updated_at)
VALUES ('u-1', 'mario.rossi@unitn.it', 'google-oauth-sub', '<aes256-gcm>', '<aes256-gcm>', 24, 'https://cdn.example/avatar.jpg', '<aes256-gcm>', 'passenger', false, 'google', 'silver', NOW(), NOW());
```

### 2.2 `driver_profiles`
**Scopo:** dati autista e documenti (RF12).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L103-L105】

| Campo | Tipo | Vincoli | Note |
| --- | --- | --- | --- |
| `user_id` | uuid | PK, FK → `users.id` | relazione 1:1 |
| `license_number_enc` | text | NOT NULL | PII cifrata |
| `plate_enc` | text | NOT NULL | PII cifrata |
| `insurance_doc_id` | uuid | FK → `documents.id` | opzionale |
| `status` | varchar | NOT NULL | `pending`/`approved`/`rejected` |

### 2.3 `rides`
**Scopo:** tratte offerte dagli autisti (RF13–RF15, RF19).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L103-L119】

| Campo | Tipo | Vincoli | Note |
| --- | --- | --- | --- |
| `id` | uuid | PK | |
| `driver_id` | uuid | FK → `users.id` | NOT NULL |
| `from_name` | varchar | NOT NULL | |
| `from_lat`/`from_lng` | numeric | NOT NULL | |
| `to_name` | varchar | NOT NULL | |
| `to_lat`/`to_lng` | numeric | NOT NULL | |
| `departure_time` | timestamp | NOT NULL | |
| `available_seats` | int | NOT NULL | |
| `price` | numeric | NOT NULL | calcolato |
| `duration_minutes` | int | NOT NULL | |
| `luggage_space` | varchar | NULL | es. `none`/`small`/`medium`/`large` |
| `pets_allowed` | boolean | NOT NULL | default `false` |
| `travel_conditions` | text | NULL | note/condizioni particolari |
| `status` | varchar | NOT NULL | `published`/`cancelled`/`completed` |
| `created_at` | timestamp | NOT NULL | |
| `updated_at` | timestamp | NOT NULL | |

**Relazioni**
- 1:N con `bookings`, `reviews`, `chat_messages`.

### 2.4 `ride_stops`
**Scopo:** soste intermedie (RF13).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L103-L105】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `ride_id` | uuid | FK → `rides.id` |
| `stop_name` | varchar | NOT NULL |
| `stop_lat`/`stop_lng` | numeric | NOT NULL |
| `position` | int | NOT NULL |

### 2.5 `bookings`
**Scopo:** prenotazioni passeggeri (RF15).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L110-L111】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `ride_id` | uuid | FK → `rides.id` |
| `passenger_id` | uuid | FK → `users.id` |
| `status` | varchar | NOT NULL (`pending`,`accepted`,`rejected`,`cancelled`,`completed`) |
| `seats` | int | NOT NULL |
| `price` | numeric | NOT NULL |
| `created_at` | timestamp | NOT NULL |
| `updated_at` | timestamp | NOT NULL |

### 2.6 `payments` (mock)
**Scopo:** placeholder pagamento legato alla prenotazione (RF18).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L113-L114】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `booking_id` | uuid | FK → `bookings.id` |
| `amount` | numeric | NOT NULL |
| `status` | varchar | NOT NULL (`pending`,`mocked`,`failed`) |
| `created_at` | timestamp | NOT NULL |

### 2.7 `auth_tokens`
**Scopo:** refresh token/sessioni per login OAuth 2.0 Google (RF1).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L89】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `user_id` | uuid | FK → `users.id` |
| `token_hash` | varchar | NOT NULL |
| `expires_at` | timestamp | NOT NULL |
| `revoked_at` | timestamp | NULL |
| `created_at` | timestamp | NOT NULL |

### 2.8 `email_verification_tokens`
**Scopo:** verifica email (RF2).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L88-L89】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `user_id` | uuid | FK → `users.id` |
| `token_hash` | varchar | NOT NULL |
| `expires_at` | timestamp | NOT NULL |
| `created_at` | timestamp | NOT NULL |

### 2.9 `reviews`
**Scopo:** valutazioni viaggio e autista (RF16).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L111-L112】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `ride_id` | uuid | FK → `rides.id` |
| `booking_id` | uuid | FK → `bookings.id` |
| `reviewer_id` | uuid | FK → `users.id` |
| `reviewee_id` | uuid | FK → `users.id` |
| `rating` | int | NOT NULL (1–5) |
| `comment` | text | NULL |
| `status` | varchar | NOT NULL (`published`,`flagged`,`removed`,`pending`) |
| `moderation_reason` | text | NULL |
| `created_at` | timestamp | NOT NULL |
| `updated_at` | timestamp | NOT NULL |

**Vincoli applicativi e di integrità**
- `UNIQUE (ride_id, reviewer_id, reviewee_id)` per impedire recensioni duplicate tra gli stessi utenti sulla stessa corsa.
- Review consentita solo se `ride.status = 'completed'` (viaggio effettivamente completato).
- Review consentita solo se `reviewer_id = bookings.passenger_id` (passeggero effettivo della corsa).

### 2.10 `reports`
**Scopo:** segnalazioni/abusi (RF16).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L111-L112】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `reporter_id` | uuid | FK → `users.id` |
| `target_type` | varchar | NOT NULL |
| `target_id` | uuid | NOT NULL |
| `reason` | text | NOT NULL |
| `status` | varchar | NOT NULL (`open`,`in_review`,`resolved`) |
| `created_at` | timestamp | NOT NULL |

### 2.11 `rewards`
**Scopo:** premi e livelli (RF22).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L120-L121】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `title` | varchar | NOT NULL |
| `description` | text | NOT NULL |
| `level_required` | varchar | NOT NULL (`bronze`,`silver`,`gold`) |
| `valid_until` | timestamp | NULL |
| `status` | varchar | NOT NULL (`active`,`expired`,`disabled`) |
| `created_at` | timestamp | NOT NULL |
| `updated_at` | timestamp | NOT NULL |

### 2.12 `notifications`
**Scopo:** notifiche per prenotazioni/richieste/rewards (RF13, RF15, RF17, RF22).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L104-L121】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `user_id` | uuid | FK → `users.id` |
| `type` | varchar | NOT NULL |
| `payload` | json | NOT NULL |
| `read_at` | timestamp | NULL |
| `created_at` | timestamp | NOT NULL |

### 2.13 `chat_messages`
**Scopo:** chat tra autista e passeggeri (RF14).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L105-L106】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `ride_id` | uuid | FK → `rides.id` |
| `sender_id` | uuid | FK → `users.id` |
| `message` | text | NOT NULL |
| `created_at` | timestamp | NOT NULL |

### 2.14 `audit_logs`
**Scopo:** auditing per modifiche account/verifiche identità (RF3, RF11).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L89-L99】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `actor_id` | uuid | FK → `users.id` |
| `action` | varchar | NOT NULL |
| `resource_type` | varchar | NOT NULL |
| `resource_id` | uuid | NOT NULL |
| `metadata` | json | NULL |
| `created_at` | timestamp | NOT NULL |

### 2.15 `ride_requests`
**Scopo:** richieste viaggio per match e analisi (RF17).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L112-L114】

| Campo | Tipo | Vincoli |
| --- | --- | --- |
| `id` | uuid | PK |
| `user_id` | uuid | FK → `users.id` |
| `from_name` | varchar | NOT NULL |
| `from_lat`/`from_lng` | numeric | NOT NULL |
| `to_name` | varchar | NOT NULL |
| `to_lat`/`to_lng` | numeric | NOT NULL |
| `requested_date` | timestamp | NOT NULL |
| `created_at` | timestamp | NOT NULL |

### 2.16 Tabelle future (placeholder)
- `documents` per archiviazione cifrata documenti autista (RF12).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L103-L105】

## 3. Indici (unici e composti) e motivazioni
- `users.email` **UNIQUE**: login e recupero profilo (RF1/RF2).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L89】
- `users.google_subject` **UNIQUE**: identificativo OAuth 2.0 Google (RF1).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L89】
- `rides (from_name, to_name, departure_time)` **INDEX**: ricerca corse per origine/destinazione/data (RF15).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L110-L111】
- `rides (driver_id, departure_time)` **INDEX**: storico corse autista (RF14).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L105-L106】
- `bookings (passenger_id, created_at)` **INDEX**: prenotazioni utente (endpoint `GET /bookings/mine`).【F:backend/README.md†L41-L55】
- `bookings (ride_id, status)` **INDEX**: gestione richieste da driver (RF14–RF15).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L105-L111】
- `payments (booking_id)` **UNIQUE**: relazione 1:1 pagamento ↔ prenotazione (RF18).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L113-L114】
- `auth_tokens (user_id, expires_at)` **INDEX**: refresh/logout (RF1).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L89】
- `email_verification_tokens (user_id, expires_at)` **INDEX**: verifica email (RF2).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L88-L89】
- `reviews (ride_id, reviewer_id, reviewee_id)` **UNIQUE**: prevenzione duplicati recensioni.
- `reviews (reviewee_id, status, created_at)` **INDEX**: listing profilo e moderazione.
- `ride_requests (from_name, to_name, requested_date)` **INDEX**: match richieste/nuove tratte (RF17).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L112-L114】

> Migrazione operativa per allineare una base dati esistente: `Database/migrate_reviews_collection.js` (aggiorna validator e indici della collection `reviews`).

## 4. Strategie di sicurezza (allineamento backend)
- **Cifratura PII**: campi sensibili in `users` e `driver_profiles` salvati cifrati con AES-256-GCM.【F:backend/README.md†L21-L31】【F:backend/README.md†L60-L63】
- **Autenticazione**: accesso esclusivamente via OAuth 2.0 Google; `users.google_subject` è l’identificativo univoco dell’utente Google.【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L89】
- **Gestione chiavi**: chiave attiva `PII_ENCRYPTION_KEY` + `PII_ENCRYPTION_KEY_ID`, con chiavi storiche in `PII_ENCRYPTION_PREVIOUS_KEYS` per rotazione.【F:backend/README.md†L21-L31】
- **Audit**: tracciare modifiche e rotazione chiavi in `audit_logs` (RF3, RF11).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L89-L99】

## 5. Retention & TTL
- `auth_tokens.expires_at` e `email_verification_tokens.expires_at`: job periodici di cleanup o policy TTL in DB (RF1–RF2).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L89】
- `chat_messages`: retention configurabile (es. 12 mesi) per ridurre volume; esportazione audit su richiesta (RF11).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L99-L100】

## 6. Mappatura RF (RF1–RF23) ↔ tabelle ↔ endpoint
> Mappatura basata su requisiti e endpoint backend esistenti.【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L122】【F:backend/README.md†L41-L55】

| Requisito | Tabelle | Endpoint correlati |
| --- | --- | --- |
| RF1 Login | `users`, `auth_tokens` | `GET /auth/oauth/google`, `GET /auth/oauth/callback`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`【F:backend/README.md†L41-L55】 |
| RF2 Registrazione + verifica email | `users`, `email_verification_tokens` | `POST /auth/verify-email`, `POST /auth/resend-verification`【F:backend/README.md†L41-L55】 |
| RF3 Verifica identità | `users`, `audit_logs` | `GET /auth/oauth/google`, `GET /auth/oauth/callback`【F:backend/README.md†L41-L55】 |
| RF8 Bio profilo | `users` | `GET /auth/me`, `PATCH /auth/me` (previsto) |
| RF10 Supporto | `reports`/`tickets` (futuro) | endpoint da definire【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L98-L100】 |
| RF11 Gestione account | `users`, `audit_logs` | `GET /auth/me` (ed endpoint aggiornamento futuro)【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L99-L100】 |
| RF12 Registrazione autista | `users`, `driver_profiles`, `documents` | endpoint da definire【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L103-L105】 |
| RF13 Inserimento tratta | `rides`, `ride_stops`, `notifications` | `POST /rides`【F:backend/README.md†L41-L55】 |
| RF14 Gestione viaggio | `rides`, `bookings`, `chat_messages` | `PATCH /bookings/:id/status`【F:backend/README.md†L41-L55】 |
| RF15 Selezione viaggio | `rides`, `bookings`, `notifications` | `GET /rides`, `POST /rides/:id/book`, `GET /bookings/mine`【F:backend/README.md†L41-L55】 |
| RF16 Valutazioni | `reviews`, `reports` | endpoint da definire【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L111-L112】 |
| RF17 Richiesta viaggio | `ride_requests`, `notifications` | endpoint da definire【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L112-L114】 |
| RF18 Pagamenti | `payments` (mock), `bookings` | endpoint da definire【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L113-L114】 |
| RF19 Calcolo costo | `rides` | `POST /rides` (calcolo)【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L117-L119】 |
| RF22 Rewards | `rewards`, `notifications` | endpoint da definire【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L120-L121】 |

## 7. Linee guida per migrazioni/compatibilità schema
- Evitare migrazioni automatiche; usare script versionati e changelog per ogni modifica schema.
- Prediligere **compatibilità retroattiva** (colonne nullable/valori default) per non rompere le API esistenti.【F:backend/README.md†L41-L55】
- In rotazione chiavi PII, pianificare re-cifratura e mantenimento temporaneo delle chiavi precedenti.【F:backend/README.md†L21-L31】【F:backend/README.md†L60-L63】

## 8. Note di scalabilità
- Tabelle ad alto volume (`chat_messages`, `audit_logs`, `notifications`) possono richiedere partizionamento per data (`created_at`) o per `user_id`.
- Per `rides` e `ride_requests`, valutare partizioni geografiche (derivate da `from_name` o regione) per velocizzare ricerche locali (RF15, RF17).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L110-L114】

---

### Riferimenti
- Architettura generale: `docs/architettura.md`.【F:docs/architettura.md†L1-L6】
- Requisiti funzionali: `docs/D1-TrentinGODescrizioneProgetto-V1.docx.md` (RF1–RF23).【F:docs/D1-TrentinGODescrizioneProgetto-V1.docx.md†L87-L122】
