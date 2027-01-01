<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/stack/copertina-scuro-fermo.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/copertina-chiaro-fermo.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/stack/copertina-scuro.svg">
  <img src="docs/stack/copertina-chiaro.svg" alt="BetterCallClaude Stack: racconti il problema, il plugin sceglie il percorso, fa lavorare gli esperti e controlla le fonti" width="100%">
</picture>

[![Version](https://img.shields.io/badge/version-3.0.0-blue)](CHANGELOG.md)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-green)](LICENSE)

Plugin di diritto italiano per Claude Code e Claude Cowork. È una **versione derivata e non ufficiale** di [BetterCallClaude Italia](https://github.com/fedec65/bettercallclaude_italia) di Federico Cesconi: agenti, comandi e server sono i suoi, l'architettura descritta qui l'ho costruita io.

> [!WARNING]
> **Nessun filtro controlla che cosa esce dal tuo computer.** Il progetto originale ha un controllo privacy automatico, qui è stato tolto. Le istruzioni dicono a Claude di inviare all'esterno solo termini giuridici generici, ma nulla lo impone. Se lavori su dati coperti da segreto professionale e vuoi quel controllo, usa [l'originale](https://github.com/fedec65/bettercallclaude_italia).

## Che cosa cambia

### Un ingresso solo

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/stack/ingresso-scuro-fermo.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/ingresso-chiaro-fermo.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/stack/ingresso-scuro.svg">
  <img src="docs/stack/ingresso-chiaro.svg" alt="Scrivi "posso firmare questo accordo?", il plugin capisce che è lavoro legale e sceglie il playbook prima-della-firma" width="100%">
</picture>

A ogni messaggio Claude valuta se è lavoro legale. Se lo è, entra in `modo-avvocato` e prende uno dei 14 playbook: parere, impugnazione, accusa, contenzioso, trattativa, termini e altri. Si può spegnere con l'impostazione `regia`.

### Si consegna solo dopo i controlli

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/stack/motore-scuro-fermo.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/motore-chiaro-fermo.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/stack/motore-scuro.svg">
  <img src="docs/stack/motore-chiaro.svg" alt="Bozza, lettura della controparte, controllo delle citazioni, consegna" width="100%">
</picture>

Nei playbook che consegnano un testo, un motore registra chi ha controllato e su quale versione. I passi cambiano da un playbook all'altro: la ricerca, per esempio, è imposta nel parere ma non nell'impugnazione. I due controlli finali ci sono sempre: un esperto legge la bozza come la controparte, un altro verifica le citazioni. Dopo due versioni bocciate il testo esce lo stesso, con le riserve scritte nelle prime righe.

### I testi integrali della Cassazione

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/stack/cassazione-scuro-fermo.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/cassazione-chiaro-fermo.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/stack/cassazione-scuro.svg">
  <img src="docs/stack/cassazione-chiaro.svg" alt="Cerca nel testo integrale dal 2022, apre la motivazione e confronta la citazione" width="100%">
</picture>

La ricerca legge le motivazioni delle decisioni depositate dal 2022, dal tuo computer. Trova anche le decisioni con numero sotto 10000, che prima sembravano inesistenti.

### Le scadenze in locale

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/stack/termini-scuro-fermo.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/termini-chiaro-fermo.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/stack/termini-scuro.svg">
  <img src="docs/stack/termini-chiaro.svg" alt="Trenta giorni dal 10 luglio 2026 nel rito penale, con agosto sospeso" width="100%">
</picture>

Sospensione feriale, festivi, sabato e termini a ritroso, con ogni passaggio stampato. Non considera patroni, rinvii eccezionali e discipline speciali.

## Come va davvero

È una versione sperimentale. L'ho provata su 4 decisioni vere della Cassazione, una corsa per caso:

| Sugli stessi 4 casi | Originale | Stack 3.0 |
|---|---|---|
| Costo medio | circa 1,9 $ | 5,45 $ |
| Tempo medio | 3,4 minuti | 17 minuti |
| Casi finiti senza un parere consegnato | 1 | 2 |

Il caso non finito dell'originale si è fermato dopo 21 secondi e ne abbassa le medie. I due dello Stack sono rimasti in attesa dell'utente: dopo quella prova ho aggiunto la consegna con riserve.

- **Qualità dei pareri: non ho prove che sia migliore.** Sui 7 casi confrontabili la prima versione dello Stack ha indovinato l'esito quanto l'originale. Con 4 casi la versione attuale non dimostra nulla.
- **Avvio automatico:** 23 messaggi legali e 7 non legali, provati due volte ciascuno. È partito su tutti i legali e su nessuno degli altri.
- **Due playbook su 14 provati per intero** su casi veri: `impugnazione` e `accusa`. Degli altri ho solo i test automatici e, tranne `ritocco`, la prova di scelta automatica.
- **Mai provata dal vivo:** la regola che consegna con riserve dopo due bocciature. Ha solo i test automatici.

## Installazione

Ha lo stesso nome interno del plugin originale: se lo hai già, disinstallalo prima.

**Claude Code**

```text
/plugin marketplace add uppifyagency/bettercallclaude-stack
/plugin install bettercallclaude-italia@bettercallclaude-stack
```

**Claude Cowork:** Personalizza > Sfoglia plugin > Personali > **+** > Aggiungi marketplace da GitHub, poi `uppifyagency/bettercallclaude-stack`. C'è anche la [guida con le schermate](bettercallclaude_italia/docs/INSTALLAZIONE.md).

Poi scrivi normalmente, per esempio: "Mi è arrivato questo decreto ingiuntivo, quanto tempo ho?". Per chiamarlo a mano: `/bettercallclaude-italia:modo-avvocato`.

## Da sapere

- **Pratica aperta:** finché una pratica è aperta, il motore vale per tutto il progetto. Può fermare agenti generici e chiederti di finire anche se parli d'altro. Per chiuderla scrivi `/bettercallclaude-italia:regia-abbandona`.
- **Server:** nove server di ricerca sono quelli remoti del progetto originale (`mcp-italia.bettercallclaude.ch`). Non li gestisco io.
- **Revisione:** il plugin prepara il lavoro, non sostituisce un avvocato. Serve la sua revisione prima di firmare o depositare.

## Documentazione

[README completo del plugin](bettercallclaude_italia/README.md) · [Cronologia delle versioni](CHANGELOG.md) · [Contribuire](CONTRIBUTING.md) · [Sicurezza](SECURITY.md)

## Licenza e crediti

[AGPL-3.0](LICENSE), come l'originale. Progetto originale di Federico Cesconi: [repository](https://github.com/fedec65/bettercallclaude_italia), [sostieni il suo lavoro](https://buymeacoffee.com/federicocesconi). Modifiche di uppifyagency da dicembre 2026, elencate nel [CHANGELOG](CHANGELOG.md).
