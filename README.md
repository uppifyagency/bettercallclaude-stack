<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/copertina-fermo.svg">
    <img src="docs/stack/copertina.svg" width="100%" alt="BetterCallClaude Stack. Racconti il problema. Il parere arriva già discusso.">
  </picture>
</p>

<p align="center">
  Un plugin di diritto italiano per Claude Code e Claude Cowork.<br>
  Sceglie il percorso, fa leggere la bozza a chi la attaccherebbe e controlla le citazioni prima di consegnare.
</p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-3.0.0-blue" alt="Versione 3.0.0"></a>
  <a href="https://github.com/uppifyagency/bettercallclaude-stack/actions/workflows/ci.yml"><img src="https://github.com/uppifyagency/bettercallclaude-stack/actions/workflows/ci.yml/badge.svg" alt="Stato dei test"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-green" alt="Licenza AGPL-3.0"></a>
</p>

<p align="center">
  <a href="#installazione"><b>Installa</b></a> ·
  <a href="#che-cosa-ho-migliorato">Che cosa ho migliorato</a> ·
  <a href="#che-cosa-sa-fare">Che cosa sa fare</a> ·
  <a href="#con-hermes-o-un-altro-agente-autonomo">Con Hermes</a> ·
  <a href="#prove-e-limiti">Prove e limiti</a>
</p>

```text
/plugin marketplace add uppifyagency/bettercallclaude-stack
/plugin install bettercallclaude-italia@bettercallclaude-stack
```

Versione derivata e **non ufficiale** di [BetterCallClaude Italia](https://github.com/fedec65/bettercallclaude_italia) di Federico Cesconi. Gli agenti, i comandi e i server di ricerca vengono dal suo progetto. Io ho costruito l'architettura che li fa lavorare insieme.

> [!WARNING]
> **Nessun filtro controlla che cosa esce dal tuo computer.** Leggi [Prima di usarlo su un cliente vero](#prima-di-usarlo-su-un-cliente-vero).

Per provare i ricorsi con Codex, leggi la [guida alla verifica indipendente con Astra](docs/stack/ricorsi-astra.md).

## Che cosa ho migliorato

### Un ingresso al posto di 32 comandi

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/ingresso-fermo.svg">
    <img src="docs/stack/ingresso.svg" width="680" alt="I comandi separati confluiscono in un solo ingresso, modo-avvocato">
  </picture>
</p>

Prima dovevi sapere quale comando chiamare. Ora scrivi che cosa ti è successo: se è lavoro legale, Claude entra in `modo-avvocato` e sceglie lui il playbook.

| Scrivi | Parte |
|---|---|
| «Posso firmare?» | `prima-della-firma` |
| «Mi è arrivato un decreto ingiuntivo, mi oppongo» | `contenzioso` |
| «Questo ricorso in Cassazione regge?» | `impugnazione` |
| «Mi offrono metà della cifra» | `trattativa` |
| «Traduci questa mail» | niente, non è lavoro legale |

Se preferisci chiamarlo tu, imposta `regia` su `su-richiesta`.

### Nessuna consegna senza contraddittorio

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/motore-fermo.svg">
    <img src="docs/stack/motore.svg" width="680" alt="La prima bozza viene bocciata, la seconda supera la controparte e il controllo delle citazioni, poi si consegna">
  </picture>
</p>

Nei playbook che consegnano un testo, un motore tiene il registro: chi ha controllato, che cosa e su quale versione. Un esperto legge la bozza come la controparte, un altro verifica le citazioni. Se cambi una frase, i controlli si riaprono.

Dopo due versioni bocciate il testo esce lo stesso, con le riserve scritte nelle prime righe.

### Legge la sentenza prima di citarla

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/cassazione-fermo.svg">
    <img src="docs/stack/cassazione.svg" width="680" alt="Una lente scorre sulla motivazione ed evidenzia il passaggio che sostiene la citazione">
  </picture>
</p>

Una citazione può esistere e non dire quello che le fai dire. La ricerca lavora sui testi integrali della Cassazione depositati dal 2022 e apre la motivazione, dal tuo computer e senza credenziali.

Trova anche le decisioni con numero sotto 10000: prima davano sempre zero risultati e sembravano inesistenti.

### Le scadenze si calcolano, non si ricordano

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/termini-fermo.svg">
    <img src="docs/stack/termini.svg" width="680" alt="Trenta giorni dal 10 luglio 2026 nel rito penale: agosto non si conta e il termine scade il 9 settembre">
  </picture>
</p>

Sospensione di agosto, festivi, sabato secondo il rito, termini a ritroso. Il calcolo gira in locale e mostra ogni passaggio:

```text
$ node scripts/termini.js --da 2026-07-10 --durata 30g --rito penale

Scadenza: mercoledi' 09/09/2026
- parte da venerdi' 10/07/2026, giorno non contato
- 31 giorni di agosto non contati
```

Non considera patroni, rinvii eccezionali e discipline speciali. Se agosto si sospende dipende dalla materia, e va verificato sulla norma.

## Che cosa sa fare

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/playbook-fermo.svg">
    <img src="docs/stack/playbook.svg" width="680" alt="Un cassetto d’archivio si apre e sale la cartella impugnazione">
  </picture>
</p>

Quattordici playbook, uno per situazione. Ognuno sa quali esperti chiamare, in che ordine e quando fermarsi. Dietro ci sono 22 agenti, 21 skill e 32 comandi.

| | Playbook | Quando serve |
|---|---|---|
| **Capire** | `domanda` | Un quesito circoscritto, senza atti |
| | `parere` | Ricerca e presa di posizione scritta |
| | `documento-ricevuto` | Un contratto, un atto o una nuova versione: dice anche che cosa è stato tolto |
| | `controllo-ampio` | Molti documenti o più materie insieme |
| **Agire** | `contenzioso` | Una causa da iniziare o da cui difendersi |
| | `impugnazione` | Appello, cassazione, reclamo, riesame |
| | `accusa` | Per pubblici ministeri e procuratori generali |
| | `trattativa` | Una proposta a cui rispondere |
| | `redazione` | Contratti, lettere, diffide, mail |
| **Chiudere** | `prima-della-firma` | L'ultimo controllo prima di firmare o inviare |
| | `termini` | Scadenze, decadenze, prescrizioni |
| | `ritocco` | Solo stile, su un testo già consegnato |
| | `pratica-grande` | Quando una sessione non basta |
| | `pausa-ripresa` | Fermarsi e riprendere da dov'eri |

## Con Hermes o un altro agente autonomo

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/agenti-fermo.svg">
    <img src="docs/stack/agenti.svg" width="680" alt="Tu scrivi su Telegram, Hermes smista, lo Stack discute e il testo controllato torna a te">
  </picture>
</p>

Un agente come [Hermes](https://github.com/NousResearch/hermes-agent) può ricevere i messaggi, tenere l'agenda e parlare con te su Telegram. Quando arriva qualcosa di legale lo passa allo Stack e ti riporta il risultato. Firmare e inviare restano a te.

**Strada completa: l'agente chiama Claude Code.** È l'unica in cui lavora anche il motore dei controlli. Vale per qualunque agente che possa usare un terminale.

```bash
git clone https://github.com/uppifyagency/bettercallclaude-stack

claude -p "/bettercallclaude-italia:modo-avvocato Mi è arrivato decreto.pdf. Quanto tempo ho?" \
  --plugin-dir ./bettercallclaude-stack/bettercallclaude_italia \
  --allowedTools "Read,Write,Edit,Bash,Skill,Agent" \
  --output-format json
```

Così l'agente può lanciare comandi e scrivere file: fallo lavorare in una cartella dedicata.

<details>
<summary><b>Solo le ricerche, come strumenti MCP</b></summary>

<br>

Norme, giustizia amministrativa, Corte costituzionale e diritto europeo sono server MCP. In Hermes si aggiungono in `~/.hermes/config.yaml`:

```yaml
mcp_servers:
  normattiva:
    url: "https://mcp-italia.bettercallclaude.ch/normattiva/mcp"
```

Poi `hermes mcp test normattiva` deve trovare 4 strumenti. Gli altri indirizzi sono in [`.mcp.json`](bettercallclaude_italia/.mcp.json).

</details>

<details>
<summary><b>Solo i programmi, da riga di comando</b></summary>

<br>

Il calcolo dei termini e la ricerca in Cassazione funzionano da soli, senza modello. Dalla cartella `bettercallclaude_italia`:

```bash
node scripts/termini.js --da 2026-07-10 --durata 30g --rito penale

sh skills/italgiure-search/scripts/cassazione.sh \
  cerca '"caparra confirmatoria" recesso' --materia civile
```

</details>

**Tre regole per un agente che lavora da solo**

1. **Chiama il playbook per nome.** In una mia prova un modello piccolo, lasciato libero, lo ha saltato, ha contato i giorni a mente e ha sbagliato la scadenza di un mese. Con il playbook chiamato per nome e un modello più capace la data era giusta. È una prova per tipo.
2. **Le riserve le accetta una persona.** Se la consegna ne ha, l'agente deve portartele, non scrivere l'ok al posto tuo.
3. **Niente invii.** Non dargli il permesso di firmare, depositare o spedire l'atto.

Ho provato dal vivo il comando per Claude Code su una domanda di termini, il collegamento di Hermes al server delle norme e i due programmi. Il giro intero, da Telegram alla consegna, non l'ho ancora provato.

## Prove e limiti

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/numeri-fermo.svg">
    <img src="docs/stack/numeri.svg" width="680" alt="Costo medio: originale 1,9 dollari, Stack 5,45. Tempo medio: originale 3,4 minuti, Stack 17">
  </picture>
</p>

È una versione sperimentale. L'ho confrontata con l'originale su 4 decisioni vere della Cassazione, una corsa per caso.

- **Non ho prove che i pareri siano migliori.** Sui 7 casi confrontabili la prima versione dello Stack ha indovinato l'esito quanto l'originale.
- **Costa e dura di più.** In un caso l'originale si è fermato dopo 21 secondi, e questo abbassa le sue medie.
- **Due casi su 4 non sono arrivati alla consegna.** Da lì è nata la consegna con riserve, che finora ha solo test automatici.
- **Parte da solo quando serve:** su tutti i 23 messaggi legali, provati due volte ciascuno, e su nessuno dei 7 non legali.
- **Due playbook su 14** li ho provati per intero su casi veri: `impugnazione` e `accusa`. Degli altri ho i test automatici e, tranne `ritocco`, la prova di scelta.

## Prima di usarlo su un cliente vero

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/riservatezza-fermo.svg">
    <img src="docs/stack/riservatezza.svg" width="680" alt="Dal computer dovrebbero uscire solo concetti giuridici, mentre nomi, importi e testi restano dentro">
  </picture>
</p>

- **Nessun filtro automatico.** L'originale ha un controllo privacy, io l'ho tolto perché interrompeva il lavoro con continue conferme. Le istruzioni dicono a Claude di mandare alle ricerche solo concetti giuridici, ma nulla lo impone. Se quel controllo ti serve, usa [l'originale](https://github.com/fedec65/bettercallclaude_italia).
- **I testi che dai a Claude arrivano al modello.** Valuta tu se puoi farlo per quella pratica.
- **I server di ricerca non sono miei.** Nove sono quelli remoti del progetto originale (`mcp-italia.bettercallclaude.ch`).
- **Una pratica aperta vale per tutto il progetto.** Il motore può fermare agenti generici e chiederti di finire anche se parli d'altro. Per chiuderla scrivi `/bettercallclaude-italia:regia-abbandona`.
- **Serve un avvocato.** Ogni testo va riletto prima di firmare o depositare.

## Installazione

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stack/installa-fermo.svg">
    <img src="docs/stack/installa.svg" width="680" alt="Scrivi «Mi offrono metà della cifra. Accetto?» e parte il playbook trattativa">
  </picture>
</p>

Il nome interno è lo stesso del plugin originale: se lo hai già, disinstallalo prima.

**Claude Code**

```text
/plugin marketplace add uppifyagency/bettercallclaude-stack
/plugin install bettercallclaude-italia@bettercallclaude-stack
```

**Claude Cowork:** Personalizza > Sfoglia plugin > Personali > **+** > Aggiungi marketplace da GitHub, poi `uppifyagency/bettercallclaude-stack`. C'è anche la [guida con le schermate](bettercallclaude_italia/docs/INSTALLAZIONE.md).

Poi scrivi normalmente, oppure chiamalo con `/bettercallclaude-italia:modo-avvocato`.

## Documentazione, licenza e crediti

[README completo del plugin](bettercallclaude_italia/README.md) · [Cronologia delle versioni](CHANGELOG.md) · [Contribuire](CONTRIBUTING.md) · [Sicurezza](SECURITY.md)

[AGPL-3.0](LICENSE), come l'originale. Il progetto originale è di Federico Cesconi: [repository](https://github.com/fedec65/bettercallclaude_italia), [sostieni il suo lavoro](https://buymeacoffee.com/federicocesconi). Le modifiche sono di uppifyagency, da dicembre 2026, elencate nel [CHANGELOG](CHANGELOG.md). Nei disegni: Young Serif, Public Sans e Courier Prime, con licenza SIL OFL.
