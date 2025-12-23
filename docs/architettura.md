1. Architettura generale
Client web: SPA React.
Client mobile: app React Native per Android + iOS.
Backend: RESTful Web API con Node.js + Express.js.
Database: MongoDB + Mongoose come ODM.
Autenticazione / autorizzazione: JWT token-based.
Documentazione API: OpenAPI 3 + swagger-ui-express.
Deploy: Render.com per il backend, hosting statico (Render / GitHub Pages) per il frontend.



# Implementazione

- Git / GitHub  
- RESTful API  
- OpenAPI  
- Web 2.0 JavaScript  
- WebAPI Node.js  
- MongoDB  
- Authentication JWT + GoogleAuth  
- Frontend  
- Deployment & CI-CD  
- Testing Jest  

---

**D2**

## Verifica requisiti funzionali RF1 e RF2

- **RF1 – effettuare login**: il backend espone `POST /auth/login` che valida email e password dell'utente e genera token di accesso/refresh, con supporto al recupero del profilo autenticato tramite `GET /auth/me`. Per l'accesso social sono presenti provider mock su `POST /auth/mock/:provider` (Google e Università) che accettano token fittizi, creano un profilo di default se non esiste e restituiscono i token JWT come le altre autenticazioni.
- **RF2 – registrare nuovo utente**: il backend implementa `POST /auth/register`, che richiede email e password, rifiuta duplicati e assegna il ruolo (`driver` o `passenger`) prima di emettere i token di sessione.
- **Integrazione lato frontend**: la schermata di login dell'app Expo chiama `onLogin` verso `POST /auth/login` per l'accesso con credenziali e fornisce due pulsanti di autenticazione mock (Google e Università) che indirizzano all'endpoint `/auth/mock/:provider`, con un messaggio esplicito che i provider sono fittizi. I token ricevuti vengono salvati e usati per sincronizzare prenotazioni, corse e profilo.
