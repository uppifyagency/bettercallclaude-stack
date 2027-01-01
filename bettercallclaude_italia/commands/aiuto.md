---
description: "Mostra il riferimento completo dei comandi, agenti disponibili, skill ed esempi d'uso."
tools:
  - Read
  - Grep
  - Glob
  - Bash
  - WebSearch
  - WebFetch
---

# Aiuto BetterCallClaude Italia

Sei invocato tramite `/bettercallclaude-italia:aiuto`. Mostra il riferimento completo dei comandi.

## Da dove si parte

Basta descrivere il problema: la skill `modo-avvocato` capisce di che pratica si tratta, sceglie il playbook, fa lavorare gli esperti e consegna dopo contraddittorio e verifica delle fonti. Per chiamarla a mano: `/bettercallclaude-italia:modo-avvocato <che cosa serve>`.

Playbook: domanda, parere, impugnazione, accusa, contenzioso, documento-ricevuto, redazione, trattativa, prima-della-firma, controllo-ampio, termini, ritocco, pratica-grande, pausa-ripresa.

I comandi qui sotto servono per chiedere un singolo passo.

## Comandi (32)

| Comando | Descrizione |
|---------|-------------|
| `/bettercallclaude-italia:legale` | Gateway intelligente — analizza intento, indirizza a specialisti |
| `/bettercallclaude-italia:legale-5step` | Pipeline completa a 5 fasi: intake → ricerca → strategia → contraddittorio → redazione |
| `/bettercallclaude-italia:legale-obiettivo` | Definisce condizione di successo legale verificabile (Goal Record) |
| `/bettercallclaude-italia:legale-loop` | Esegue ciclo worker-valutatore contro un Goal Record |
| `/bettercallclaude-italia:mappa-legale` | Traccia una pratica grande come mappa decisionale wayfinder |
| `/bettercallclaude-italia:percorso-legale` | Lavora un ticket decisionale di una mappa wayfinder |
| `/bettercallclaude-italia:raffina` | Trasforma query legali vaghe in prompt strutturati |
| `/bettercallclaude-italia:ricerca` | Cerca precedenti giuridici italiani e compila memorie di ricerca |
| `/bettercallclaude-italia:ricerca-web <sito> <domanda>` | Ricerca in sola lettura su portali legali protetti da login tramite browser |
| `/bettercallclaude-italia:strategia` | Sviluppa strategia processuale con valutazione del rischio |
| `/bettercallclaude-italia:redazione` | Redige documenti legali italiani con corretta formattazione delle citazioni |
| `/bettercallclaude-italia:citazione` | Verifica e formatta citazioni giuridiche italiane |
| `/bettercallclaude-italia:verifica` | Valida citazioni giuridiche italiane in bulk |
| `/bettercallclaude-italia:precedente` | Cerca e analizza precedenti della Cassazione |
| `/bettercallclaude-italia:nazionale` | Analizza secondo il diritto nazionale italiano |
| `/bettercallclaude-italia:regionale` | Analizza secondo il diritto regionale per una regione specifica |
| `/bettercallclaude-italia:contraddittorio` | Esegue analisi avversariale a tre agenti |
| `/bettercallclaude-italia:briefing` | Briefing strutturato pre-esecuzione |
| `/bettercallclaude-italia:flusso` | Definisce ed esegue workflow legali multi-agente (inclusi i flussi salvati) |
| `/bettercallclaude-italia:crea-flusso` | Crea un flusso di lavoro personalizzato riutilizzabile combinando gli agenti del plugin |
| `/bettercallclaude-italia:traduci` | Traduce documenti legali IT/EN |
| `/bettercallclaude-italia:analisi-doc` | Analizza documenti legali |
| `/bettercallclaude-italia:triage-nda` | Triage NDA: classifica GREEN/YELLOW/RED secondo diritto italiano |
| `/bettercallclaude-italia:cronologia-legale` | Cronologia legale documentata da atti di causa |
| `/bettercallclaude-italia:riassumi` | Consolida output delle pipeline multi-agente |
| `/bettercallclaude-italia:regia-accetta` | Accetta le riserve sulla versione mostrata. Vale solo se lo scrive l'utente |
| `/bettercallclaude-italia:regia-abbandona` | Chiude una pratica senza consegna. Vale solo se lo scrive l'utente |
| `/bettercallclaude-italia:start` | Onboarding — verifica MCP, guida playbook, esempi d'uso |
| `/bettercallclaude-italia:doctor` | Diagnostica server MCP con guida contestuale |
| `/bettercallclaude-italia:configurazione` | Alias per /start (deprecato) |
| `/bettercallclaude-italia:versione` | Visualizza versione plugin e stato sistema |
| `/bettercallclaude-italia:aiuto` | Mostra questo aiuto |

## Agenti (22)

| Agente | Ruolo |
|-------|------|
| orchestrator | Coordina workflow multi-agente |
| researcher | Ricerca Cassazione, interpretazione normativa |
| web-research-specialist | Sintesi della ricerca web su portali protetti da login |
| strategist | Strategia processuale, valutazione causa |
| drafter | Redazione atti legali |
| citation | Verifica e formattazione citazioni |
| compliance | CONSOB, Banca d'Italia, AGCM, IVASS |
| data-protection | GDPR, Codice Privacy, DPIA |
| risk | Quantificazione rischio, analisi settlement |
| procedure | Termini CPC/CPP, competenza giurisdizionale |
| fiscal | Diritto tributario, CDI, transfer pricing |
| corporate | S.p.A./S.r.l., M&A, governance |
| realestate | Immobili, catasto, locazioni |
| translator | Traduzione giuridica IT/EN |
| regional | Tutte le 20 regioni italiane |
| summarizer | Consolidamento output pipeline |
| prompt-engineer | Affinamento query, raccomandazione workflow |
| chronology-builder | Estrae eventi di cronologia con provenienza documento+locus |
| briefing | Coordinatore briefing pre-esecuzione |
| judicial | Sintesi neutrale in workflow avversariale |
| advocate | Costruisce caso pro-posizione |
| adversary | Sfida posizioni giuridiche |

## Skill (21)

| Skill | Scopo |
|-------|---------|
| modo-avvocato | Ingresso unico: sceglie il playbook e guida la pratica fino alla consegna |
| italian-legal-research | Ricerca precedenti Cassazione + routing giurisdizionale |
| legal-web-research | Ricerca in sola lettura su portali legali protetti da login |
| italgiure-search | Cerca nel testo integrale delle decisioni della Cassazione dal 2022 e le legge |
| italgiure-browser | Interrogazione area riservata ItalGiure dal browser autenticato |
| italian-legal-translation | Traduzione giuridica IT/EN |
| italian-legal-drafting | Redazione documenti + integrazione playbook |
| compliance-frameworks | Valutazione conformita regolamentare |
| privacy-routing | Protezione segreto professionale + fallback Cowork |
| italian-legal-strategy | Sviluppo strategia di causa |
| legal-intake | Intake unificato: modalita Refine + Briefing |
| italian-citation-formats | Formattazione citazioni |
| citation-content-verify | Verifica sostanziale citazioni (esistenza server-side via citation-verify-ita + implicazione) |
| italian-document-analysis | Intelligenza documentale + integrazione playbook |
| data-protection-law | Conformita GDPR/Codice Privacy |
| adversarial-analysis | Stress-test a tre agenti |
| legal-5step-framework | Pipeline end-to-end a 5 fasi |
| legal-chronology | Cronologia legale con provenienza obbligatoria e termini calcolabili via compute_deadlines |
| legal-evaluator | Motore verdetti per sistema goal-loop |
| legal-wayfinder | Mappe decisionali per pratiche grandi o nebbiose |

**Risorse condivise** (non skill attivabili):
- `shared/SKILL.md` — Convenzione output-as-file (bcc-output/)
- `shared/references/italian-jurisdictions.md` — Profili 20 regioni italiane

## Esempi d'Uso

```
/bettercallclaude-italia:start

/bettercallclaude-italia:legale Voglio valutare la mia esposizione ai sensi dell'art. 1218 CC per ritardata consegna

/bettercallclaude-italia:raffina Ho problemi con il mio locatore

/bettercallclaude-italia:ricerca Art. 1218 CC responsabilita contrattuale per ritardata consegna

/bettercallclaude-italia:ricerca-web legalis.it giurisprudenza su art. 1218 CC

/bettercallclaude-italia:strategia Contenzioso locativo a Milano, locatore chiede EUR 200k danni

/bettercallclaude-italia:redazione Contratto di lavoro per ingegnere software a Roma, bilingue IT/EN

/bettercallclaude-italia:contraddittorio La clausola di non concorrenza in questo contratto di lavoro e valida?

/bettercallclaude-italia:flusso litigation-prep Risarcimento danni contro produttore

/bettercallclaude-italia:crea-flusso Pipeline personalizzata: ricerca → strategia → redazione con checkpoint

/bettercallclaude-italia:briefing Prepara lite completa per inadempimento art. 1218 CC, EUR 500K, Milano

/bettercallclaude-italia:regionale LOM Giurisdizione del Tribunale delle Imprese per contratti oltre EUR 30k

/bettercallclaude-italia:legale-5step Analisi completa responsabilita contrattuale art. 1218 CC, EUR 300k

/bettercallclaude-italia:legale-5step --breve --regione=LOM Contenzioso locativo a Milano

/bettercallclaude-italia:triage-nda @nda.pdf Classifica questo NDA

/bettercallclaude-italia:legale-obiettivo citazioni-pulite --target=bozza-parere.md

/bettercallclaude-italia:legale-loop goal_20260521_abc123

/bettercallclaude-italia:analisi-doc @contratto.pdf Analizza questo contratto di locazione commerciale

/bettercallclaude-italia:doctor
```

## Supporto Linguistico

| Lingua | Codice | Contesto Legale |
|----------|------|---------------|
| Italiano | IT | Primario: CC, CP, CPC, Cassazione. Lingua ufficiale di tutti i tribunali italiani. |
| Inglese | EN | Lingua di lavoro con mappatura terminologia giuridica italiana. |

## Privacy

Il plugin non controlla automaticamente ciò che esce dal computer e non chiede conferme. La regola sta nelle istruzioni: all'esterno vanno solo termini giuridici generici, mai nomi, codici, importi o testi della pratica. Per elaborare contenuto riservato in locale c'è il wrapper `ollama` (avvia `ollama serve`).

L'avvocato resta responsabile del segreto professionale (art. 622 c.p., L. 247/2012, art. 13 CDF).

## Disclaimer Professionale

BetterCallClaude Italia e uno strumento di ricerca e analisi legale. Tutti gli output richiedono revisione e validazione da un avvocato qualificato prima dell'uso. Questo strumento non costituisce parere legale.

$ARGUMENTS
