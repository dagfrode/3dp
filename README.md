# 3dp

3D-printing på dagfrode.com/3dp/: en forside og en priskalkulator.

- `index.html` er forsiden
- `kalkulator/` er priskalkulatoren: kostnader, vennepris/normalpris/egendefinert pris, lokal lagring, deling via URL og JSON-eksport/-import
- `shared/` inneholder design og temabryter (samme tokens og `mode`-nøkkel som resten av nettstedet)

## Prinsipper

- Ren HTML, CSS og JavaScript (ES-moduler). Ingen byggesteg, ingen avhengigheter.
- Ingen backend, analyse eller tredjepartsressurser. Alt lagres i nettleserens `localStorage` (nøkler med prefiks `3dp.`).
- Delingslenker (`#estimate=…`) komprimeres med nettleserens innebygde `CompressionStream`. Kunde/mottaker utelates som standard.

## Kjøre lokalt

ES-moduler krever http, ikke `file://`:

```sh
python3 -m http.server 8000
# åpne http://localhost:8000/kalkulator/
```

## Tester

Bruker Nodes innebygde testrunner (Node 18+), uten avhengigheter:

```sh
node --test tests/*.test.js
```

## Publisering

GitHub Pages fra `main` / rot. Filene i repoet er det som serveres.
