#!/bin/sh
# Cerca e legge decisioni della Cassazione nell'indice pubblico SentenzeWeb.
#   cassazione.sh cerca '"periculum in mora" confisca' [--materia civile|penale] [--anno 2025] [--sezione U] [--tipo sentenza]
#   cassazione.sh leggi 3734/2024 --materia penale [--tutto]
Q="$(dirname "$0")/italgiure-query.js"
azione=$1; termini=$2
[ $# -ge 2 ] || { sed -n '2,4p' "$0"; exit 2; }
shift 2
case $azione in
  cerca) q=$(node "$Q" build-testo --query "$termini" "$@") || exit 2
    dati='rows=8&start=0&wt=json&fl=id,szdec,tipoprov,datdec,numdec,anno&sort=score desc&hl=true&hl.fl=ocr&hl.snippets=2&hl.fragsize=450'; uscita=estratti ;;
  leggi) q=$(node "$Q" build-lettura --query "$termini" "$@") || exit 2
    dati='rows=2&start=0&wt=json&fl=id,szdec,tipoprov,datdec,numdec,anno,ocr,ocrdis'; uscita=testo ;;
  *) sed -n '2,4p' "$0"; exit 2 ;;
esac
case " $* " in *" --tutto "*) tutto=--tutto ;; *) tutto= ;; esac
f=$(mktemp) || exit 1
trap 'rm -f "$f"' EXIT
curl -sS --fail-with-body -m 40 -X POST 'https://www.italgiure.giustizia.it/sncass/isapi/hc.dll/sn.solr/sn-collection/select?app.query' \
  --data-urlencode "q=$q" --data "$dati" > "$f"
c=$?
if [ $c -ne 0 ]; then
  [ $c -eq 28 ] && echo "RICERCA FALLITA: ItalGiure non risponde da questa rete. Non e' una ricerca senza risultati." || echo "RICERCA FALLITA (curl $c). Non e' una ricerca senza risultati."
  exit 1
fi
node "$Q" $uscita $tutto < "$f"
