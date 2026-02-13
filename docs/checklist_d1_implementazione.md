# Checklist implementazione rispetto a D1 (RF/RNF)

> Documento di allineamento tra requisiti del D1 e stato dell'implementazione corrente nel repository.
> Stato usato:
> - ✅ Implementato
> - 🟡 Parziale
> - ❌ Non implementato

## Requisiti funzionali (RF)

| Requisito | Stato | Note sintetiche |
|---|---|---|
| RF1 Login OAuth/JWT | ✅ | Flusso OAuth con provider + callback, refresh token, logout, sessioni JWT. |
| RF2 Registrazione utente | 🟡 | Registrazione locale disabilitata; creazione account avviene al primo login OAuth. |
| RF3 Verifica identità (SPID/CIE/Unitn) | 🟡 | Esiste router `identity`, ma non risulta montato nel server principale. |
| RF4 Catalogo premi | ✅ | Catalogo premi, saldo, storico e tier progress presenti. |
| RF5 Visualizzazione statistiche | 🟡 | Dashboard frontend con dati e riepiloghi, ma non completa come da D1 (grafici/export PDF-CSV). |
| RF6 Chat autista-passeggero | 🟡 | Chat testuale presente (ride/booking), senza E2E, immagini e moderazione avanzata. |
| RF7 Ricerca viaggi | ✅ | Ricerca corse + filtri base + autocomplete Places. |
| RF8 Personalizzazione bio profilo | 🟡 | UI di personalizzazione presente; tracciamento storico lato frontend, non completo lato backend dedicato. |
| RF9 Pagina report/ticket | ✅ | Creazione ticket, storico utente, aggiornamento stato (admin). |
| RF10 Pagina supporto | 🟡 | Canale ticket presente; FAQ/chatbot non completi. |
| RF11 Gestione account/GDPR | 🟡 | Presente eliminazione account e campi audit; export dati e flussi GDPR completi da estendere. |
| RF12 Registrazione come autista | ✅ | Richiesta verifica autista con documenti, workflow e invio a operatore. |
| RF13 Inserimento tratta (con soste) | 🟡 | Creazione tratta implementata; gestione soste intermedie non completa. |
| RF14 Gestione specifiche viaggio | 🟡 | Gestione posti/prenotazioni presente; altri dettagli (es. bagagli/policy avanzate) parziali. |
| RF15 Selezionare viaggio | ✅ | Ricerca + prenotazione corsa implementate. |
| RF16 Valutazione viaggio/autista | ❌ | Sistema recensioni/rating non trovato. |
| RF17 Richiesta aggiornamento viaggio | 🟡 | Notifiche/richieste presenti in forma base (`request-notification`), non complete come D1. |
| RF18 Pagamento | ❌ | Integrazione pagamento (Stripe/PayPal/GPay + escrow) non trovata. |
| RF19 Calcolo costo viaggio | 🟡 | Presente funzione mock di calcolo, non algoritmo completo dinamico. |
| RF20 Notifiche aggiornamento viaggio | 🟡 | Notifiche email su alcuni eventi; push/multi-canale real-time non completo. |
| RF21 Banner pubblicitari/informativi | ❌ | Funzionalità non trovata. |
| RF22 Aggiornamento pagina rewards | 🟡 | Sync rewards presente lato API/frontend; logica completa di campagne/scadenze da estendere. |
| RF23 Bot informativo | ❌ | Bot informativo non trovato. |
| RF24 Leaderboard | ❌ | Classifica autisti non trovata. |
| RF25 Sistema emergenze/incidente | ❌ | Pulsante emergenza + workflow 112/help desk non trovato. |
| RF26 Regolamento/termini d’uso | 🟡 | Schermata termini presente frontend; gestione notifiche obbligatorie a modifiche termini non completa. |

## Requisiti non funzionali (RNF)

| Requisito | Stato | Note sintetiche |
|---|---|---|
| RNF1 Compatibilità (web/mobile) | 🟡 | Frontend Expo web presente; verifica completa su Android/iOS da validare in esercizio. |
| RNF2 Performance | 🟡 | Nessun SLO/SLA misurato in repo (target 2s non verificato formalmente). |
| RNF3 Scalabilità | 🟡 | Stack scalabile per natura, ma assenti prove/load test/strategie autoscaling documentate. |
| RNF4 Affidabilità | 🟡 | Presenza health endpoint e gestione errori base; mancano metriche SRE e obiettivi uptime. |
| RNF5 Sicurezza | 🟡 | JWT, hashing password, cifratura campi PII presenti; E2E chat e hardening completo da estendere. |
| RNF6 Facilità d’uso | 🟡 | UI strutturata con navigazione; non risultano test UX formalizzati. |
| RNF7 Manutenibilità | ✅ | Architettura modulare (routes/models/middleware), documentazione tecnica e OpenAPI presenti. |
| RNF8 Accessibilità | ❌ | Non risultano verifiche WCAG strutturate. |
| RNF9 Lingua (IT/EN) | ❌ | Internationalization completa non trovata. |
| RNF10 Privacy (GDPR) | 🟡 | Presenza audit/consensi/cancellazione base; flussi completi (export/ciclo vita) da completare. |
| RNF11 Efficienza energetica | ❌ | Nessuna evidenza specifica in repo. |
| RNF12 Supportabilità | 🟡 | Ticket/report implementati; SLA supporto e processi completi non documentati. |
| RNF13 Integrazione API esterne (Maps) | ✅ | Integrazione Google Places (autocomplete/details) presente. |
| RNF14 Servizi di pagamento | ❌ | Integrazioni pagamento non trovate. |
| RNF15 Localizzazione real-time | ❌ | Tracking veicolo real-time non trovato. |
| RNF16 Calcolo automatico costi | 🟡 | Calcolo presente ma in versione mock/base. |
| RNF17 Sincronizzazione dati app-server | 🟡 | Sync API e fetch periodici presenti; offline-first/conflitti non completi. |
| RNF18 Supporto tecnico fisico | ❌ | Processo organizzativo non implementabile direttamente nel codice. |
| RNF19 Verifica patente desk fisico | 🟡 | Workflow documenti + revisione umana supportato via richiesta autista, ma senza console desk dedicata. |

## Priorità suggerite (prossimi step)

1. **Abilitare e integrare pienamente RF3** (mount route identity + flusso frontend completo).
2. **Completare RF18/RNF14** con provider pagamenti reali e stati transazione.
3. **Completare RF16 + RF24** (recensioni e leaderboard).
4. **Portare RF6 a conformità D1** (immagini, retention, moderazione, eventuale E2E).
5. **Rendere robusti i requisiti GDPR/WCAG/i18n** (RF11, RNF8, RNF9, RNF10).
