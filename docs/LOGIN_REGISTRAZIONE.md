Obiettivo
L’utente clicca “Accedi con Google”.
Google fa autenticazione e ti restituisce un ID token (OpenID Connect).
Il tuo backend:
verifica il token (firma, audience, issuer, scadenza)
controlla che l’email sia verificata
permette accesso solo se l’email è UniTrento (es. @unitn.it e/o @studenti.unitn.it)
se è il primo accesso, crea il profilo utente nel tuo DB (“registrazione implicita”).


Come modellare “login” e “registrazione”
Login
Se l’utente è già nel tuo DB → login e sessione.
Registrazione (senza form password)
Se l’utente non esiste nel tuo DB ma ha email UniTrento → crei record utente con eventuali ruoli/permessi,Poi apri sessione.
In pratica: la prima volta è “registrazione”, le altre è “login”.
Vincolo “solo email istituzionali”: dove metterlo
Mettilo sul backend
Nel backend fai il controllo.
Regola tipica:
accetta se email_verified == true
e email termina con:
@unitn.it
e/o @studenti.unitn.it
Se non matcha → ritorni 403/una pagina “accesso non consentito”.

