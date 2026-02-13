# Stato implementazione requisiti D1

Questo documento riassume lo stato dei requisiti del D1 confrontandoli con l'implementazione attuale del repository.

## Legenda stato

- Implementato: requisito coperto in modo sostanziale.
- Parziale: requisito presente solo in parte o con limiti rilevanti.
- Non implementato: requisito non presente.

---

## Requisiti funzionali (RF)

### RF implementati

| Requisito | Stato | Evidenza sintetica |
|---|---|---|
| RF1 - Login OAuth/JWT | Implementato | Flusso OAuth con provider, callback, refresh token, logout e sessioni JWT. |
| RF4 - Catalogo premi | Implementato | Catalogo, saldo, storico transazioni e progressione tier disponibili. |
| RF7 - Ricerca viaggi | Implementato | Ricerca corse con filtri base e autocomplete indirizzi. |
| RF9 - Report/Ticket | Implementato | Creazione ticket, elenco personale e aggiornamento stato lato admin. |
| RF12 - Registrazione come autista | Implementato | Invio documenti per verifica e workflow verso operatore. |
| RF15 - Selezione viaggio | Implementato | Ricerca e prenotazione corsa presenti. |
| RF16 - Valutazione viaggio/autista | Implementato | Endpoint recensioni, moderazione, aggregati rating/autista e ranking corse documentati. |

### RF parzialmente implementati

| Requisito | Stato | Gap principale |
|---|---|---|
| RF2 - Registrazione utente | Parziale | Registrazione locale disabilitata; account creato al primo login OAuth. |
| RF3 - Verifica identità (SPID/CIE/Unitn) | Parziale | Router dedicato presente ma non pienamente integrato nel server principale. |
| RF5 - Visualizzazione statistiche | Parziale | Dashboard presente, ma non completa come da D1 (es. export PDF/CSV). |
| RF6 - Chat autista-passeggero | Parziale | Chat testuale disponibile; mancanti cifratura E2E, immagini e moderazione avanzata. |
| RF8 - Personalizzazione bio profilo | Parziale | Personalizzazione UI disponibile; persistenza e tracciamento backend da completare. |
| RF10 - Supporto | Parziale | Ticket disponibile; FAQ/chatbot non completi. |
| RF11 - Gestione account/GDPR | Parziale | Presente cancellazione account e audit base; flussi GDPR completi da estendere. |
| RF13 - Inserimento tratta (con soste) | Parziale | Creazione tratta presente; soste intermedie non complete. |
| RF14 - Gestione specifiche viaggio | Parziale | Posti/prenotazioni presenti; dettagli avanzati (es. bagagli) incompleti. |
| RF17 - Richiesta aggiornamento viaggio | Parziale | Presente forma base di richiesta notifica; non completa come D1. |
| RF19 - Calcolo costo viaggio | Parziale | Presente logica mock; manca algoritmo completo dinamico. |
| RF20 - Notifiche aggiornamento viaggio | Parziale | Email su alcuni eventi; push/multi-canale real-time non completi. |
| RF22 - Aggiornamento pagina rewards | Parziale | Sincronizzazione base presente; campagne/scadenze da completare. |
| RF26 - Regolamento/termini d'uso | Parziale | Schermata termini presente; notifiche obbligatorie su modifiche non complete. |

### RF non implementati

| Requisito | Stato | Note |
|---|---|---|
| RF18 - Pagamento | Non implementato | Integrazione pagamenti (Stripe/PayPal/GPay, escrow) non presente. |
| RF21 - Banner informativi/pubblicitari | Non implementato | Funzionalità non trovata. |
| RF23 - Bot informativo | Non implementato | Funzionalità non trovata. |
| RF24 - Leaderboard | Non implementato | Classifica autisti non presente. |
| RF25 - Emergenze/incidenti | Non implementato | Pulsante emergenza e workflow 112/help desk non presenti. |

---

## Requisiti non funzionali (RNF)

### RNF implementati

| Requisito | Stato | Evidenza sintetica |
|---|---|---|
| RNF7 - Manutenibilità | Implementato | Struttura modulare backend, middleware dedicati, documentazione API presente. |
| RNF13 - Integrazione API esterne (Maps) | Implementato | Integrazione Google Places (autocomplete/details) presente. |

### RNF parzialmente implementati

| Requisito | Stato | Gap principale |
|---|---|---|
| RNF1 - Compatibilità | Parziale | Frontend web presente; validazione completa su Android/iOS da consolidare. |
| RNF2 - Performance | Parziale | Mancano metriche formali/SLO per verificare target prestazionali. |
| RNF3 - Scalabilità | Parziale | Architettura adatta, ma senza prove/load test e piano autoscaling documentato. |
| RNF4 - Affidabilità | Parziale | Presente health check e gestione errori base; assenti metriche uptime/SRE. |
| RNF5 - Sicurezza | Parziale | JWT e cifratura PII presenti; hardening completo non concluso. |
| RNF6 - Facilità d'uso | Parziale | Interfaccia strutturata; test UX formali non evidenziati. |
| RNF10 - Privacy | Parziale | Elementi GDPR presenti; flussi completi export/ciclo vita da completare. |
| RNF12 - Supportabilità | Parziale | Canale ticket disponibile; SLA e processi operativi non completi. |
| RNF16 - Calcolo automatico costi | Parziale | Calcolo presente in forma base/mock. |
| RNF17 - Sincronizzazione dati | Parziale | Sincronizzazione API presente; gestione offline/conflitti da completare. |
| RNF19 - Verifica patente (desk fisico) | Parziale | Workflow documenti presente; manca strumento desk dedicato. |

### RNF non implementati

| Requisito | Stato | Note |
|---|---|---|
| RNF8 - Accessibilità | Non implementato | Verifiche WCAG non evidenziate. |
| RNF9 - Lingua (IT/EN) | Non implementato | Internazionalizzazione completa non presente. |
| RNF11 - Efficienza energetica | Non implementato | Nessuna evidenza specifica in repository. |
| RNF14 - Servizi di pagamento | Non implementato | Integrazioni pagamento non presenti. |
| RNF15 - Localizzazione real-time | Non implementato | Tracking veicolo real-time non presente. |
| RNF18 - Supporto tecnico fisico | Non implementato | Requisito organizzativo non implementabile direttamente nel codice. |

---

## Priorità consigliate

1. Completare identità e onboarding autista (RF3, RF12, RNF19).
2. Implementare pagamenti end-to-end (RF18, RNF14).
3. Completare gamification avanzata e classifica autisti (RF24).
4. Portare la chat a conformità D1 (RF6).
5. Consolidare compliance e qualità trasversale (RF11, RNF8, RNF9, RNF10).
