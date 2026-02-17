export const buildReportTermsTexts = (maxMessages) => {
  const safeMaxMessages = Number.isFinite(Number(maxMessages)) ? Number(maxMessages) : 15;

  return {
    it: `Il sistema di segnalazione (di seguito “Report”) consente agli utenti di TrentinGO di comunicare comportamenti scorretti, violazioni dei Termini e Condizioni, problemi tecnici, incidenti o altre situazioni rilevanti relative all’utilizzo della piattaforma o allo svolgimento di un viaggio.

L’invio di un Report deve avvenire in buona fede, in modo veritiero, circostanziato e pertinente ai fatti. L’utente si assume la piena responsabilità del contenuto della segnalazione trasmessa.

Non è consentito utilizzare il sistema di Report per:
• inviare segnalazioni false o strumentali;
• formulare accuse diffamatorie o non verificabili;
• inserire contenuti offensivi, discriminatori o lesivi della dignità altrui;
• comunicare informazioni non pertinenti rispetto all’oggetto della segnalazione;
• esercitare pressioni indebite su altri utenti.

Ogni segnalazione viene registrata nel sistema con data e ora di invio e può essere esaminata dal personale autorizzato incaricato della gestione dei ticket. TrentinGO si riserva il diritto di valutare autonomamente la fondatezza delle segnalazioni ricevute e di adottare, ove necessario, provvedimenti nei confronti degli utenti coinvolti, quali richiami, sospensioni o cancellazioni dell’account, nel rispetto dei Termini e della normativa applicabile.

Le segnalazioni sono trattate in modo riservato. I dati personali contenuti nel Report sono trattati esclusivamente per la gestione della segnalazione, per la tutela della sicurezza della piattaforma e per l’adempimento di eventuali obblighi di legge, in conformità al Regolamento (UE) 2016/679 (GDPR) e alla normativa nazionale vigente. I dati non saranno utilizzati per finalità commerciali.

L’utente può scegliere di condividere volontariamente, per la sola revisione della segnalazione, un estratto della chat collegata al contesto segnalato (chat privata o avvisi viaggio), fino a un massimo di ${safeMaxMessages} messaggi recenti. Tale condivisione richiede un consenso esplicito aggiuntivo prima dell’invio.

Qualora la segnalazione riguardi comportamenti potenzialmente illeciti o incidenti gravi, TrentinGO potrà, nei casi previsti dalla legge, collaborare con le autorità competenti fornendo le informazioni richieste.

L’utente prende atto che l’invio di un Report non garantisce automaticamente l’adozione di un provvedimento nei confronti dell’utente segnalato. Ogni decisione sarà presa a seguito di una valutazione interna, eventualmente anche dopo aver ascoltato le parti coinvolte.

L’uso abusivo o reiteratamente infondato del sistema di segnalazione può comportare la sospensione o la cancellazione dell’account dell’utente che ne abbia fatto uso improprio.

Procedendo con l’invio della segnalazione, l’utente dichiara di aver letto e compreso le presenti condizioni e conferma che le informazioni fornite sono veritiere e complete secondo la propria conoscenza.`,
    en: `The reporting system (hereinafter “Report”) allows TrentinGO users to report improper behavior, violations of Terms and Conditions, technical issues, incidents, or other relevant situations related to platform use or ride execution.

A Report must be submitted in good faith, truthfully, with sufficient detail, and in relation to the reported facts. The user assumes full responsibility for the content of the submitted report.

The Report system must not be used to:
• submit false or instrumental reports;
• make defamatory or non-verifiable accusations;
• include offensive, discriminatory, or dignity-infringing content;
• provide information not relevant to the subject of the report;
• exert undue pressure on other users.

Each report is recorded in the system with submission date and time and may be reviewed by authorized staff responsible for ticket management. TrentinGO reserves the right to independently assess the merits of received reports and, where necessary, take actions toward involved users, such as warnings, suspensions, or account deletion, in compliance with the Terms and applicable law.

Reports are handled confidentially. Personal data contained in a Report are processed exclusively for report management, platform safety protection, and compliance with legal obligations, in accordance with Regulation (EU) 2016/679 (GDPR) and applicable national law. Data will not be used for commercial purposes.

The user may voluntarily share, for report review only, an excerpt of chat messages linked to the reported context (private chat or ride notices), up to a maximum of ${safeMaxMessages} recent messages. Such sharing requires additional explicit consent before submission.

If a report concerns potentially unlawful conduct or serious incidents, TrentinGO may, where required by law, cooperate with competent authorities and provide requested information.

The user acknowledges that submitting a Report does not automatically guarantee that action will be taken against the reported user. Any decision will follow internal assessment, potentially after hearing involved parties.

Abusive or repeatedly unfounded use of the reporting system may result in suspension or deletion of the reporting user’s account.

By proceeding with report submission, the user declares they have read and understood these conditions and confirms that provided information is truthful and complete to the best of their knowledge.`,
  };
};
