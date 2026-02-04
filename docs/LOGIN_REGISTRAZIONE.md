Obiettivo
L’utente clicca “Accedi con Google”.
Google fa autenticazione e ti restituisce un ID token (OpenID Connect).
Il tuo backend:
verifica il token (firma, audience, issuer, scadenza)
controlla che l’email sia verificata
permette accesso solo se l’email è UniTrento (es. @unitn.it e/o @studenti.unitn.it)
se è il primo accesso, crea il profilo utente nel tuo DB (“registrazione implicita”).
