# RF16 — Valutare viaggio e autista: formula di ranking e regole trasparenti

Questa sezione documenta la logica usata dal backend per:

1. aggregare le recensioni autista,
2. mostrare (o nascondere) il rating pubblico,
3. ordinare i risultati di ricerca corse in modo spiegabile.

## 1) Aggregati denormalizzati su utente autista

Nel profilo `User` vengono mantenuti i campi:

- `driverRatingAvg`: media pesata (1..5) delle review pubblicate,
- `driverRatingCount`: numero review pubblicate,
- `driverTrustScore`: punteggio affidabilità normalizzato (0..1).

Gli aggregati vengono ricalcolati ad ogni evento rilevante su review (`create`, `update/moderation`, `remove` via stato `removed`).

## 2) Peso temporale review recenti/vecchie

Per dare più rilevanza alle review recenti si usa un decadimento esponenziale:

- `halfLifeDays = 180`
- `weight_i = exp(-ln(2) * ageDays_i / halfLifeDays)`

Media rating pesata:

- `weightedAvg = sum(rating_i * weight_i) / sum(weight_i)`

## 3) Cold-start guardrail (nuovi autisti)

Per non penalizzare chi ha poche review:

- il contributo rating nella ricerca non usa direttamente la media, ma una versione **smussata** con prior e confidenza,
- con poche review il sistema resta vicino ad un valore neutro,
- aumentando il numero review, il sistema converge ai dati reali.

Parametri attivi:

- `ratingPriorMean = 4.2`
- `ratingPriorWeight = 4`
- `trustNeutralScore = 0.65`
- `trustConfidenceReviews = 10`

## 4) Visibilità rating pubblico

Il rating è visibile solo se:

- `driverRatingCount >= 3`

Sotto soglia:

- il backend continua a usare i dati internamente per ranking/stabilità,
- ma `driverRatingAvg` viene mascherato in output (`null`) per evitare segnali statistici poco robusti.

## 5) Score composito ordinamento corse

Per `GET /rides`, il ranking usa:

- compatibilità tratta (`routeCompatibility`),
- componente rating autista (`rating`, cold-start safe),
- affidabilità (`trust`).

Formula:

- `score = 0.55 * routeCompatibility + 0.30 * rating + 0.15 * trust`

Dettaglio componenti:

- `routeCompatibility` in [0..1], calcolata da corrispondenza `from/to` (exact/prefix/contains),
- `rating` in [0..1], normalizzato da rating 1..5 e corretto da confidenza,
- `trust` in [0..1], da `driverTrustScore`.

A parità di score totale, la corsa più prossima temporalmente viene prima.
