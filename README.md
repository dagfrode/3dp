# 3dp

3D-printing på dagfrode.com/3dp/: en forside og en priskalkulator.

- `index.html` er forsiden
- `kalkulator/` er priskalkulatoren: kostnader, vennepris/normalpris/egendefinert pris, lokal lagring, deling via URL og JSON-eksport/-import
  - **Oppdrag (design + print):** «Engangskostnader» (design, testprint, andre) betales én gang og fordeles på stykkprisen. «Kostnadene gjelder: per sett» ganger maskin, materialer, komponenter, andre kostnader, svinn og arbeid med antall. Stykkpris = (engangskostnader + per-sett-kostnader × antall + fortjeneste) / antall, og en tabell viser stykkprisen ved 1, 5, 10 og 25 sett.
  - **Fast fortjeneste per stk** er en tredje fortjenestemetode (ved siden av påslag og margin). Beløpet ganges med antall og legges på totalen. Engangskostnader får ikke påslag, så fortjenesten per stk blir akkurat beløpet.
  - Design under engangskostnader erstatter «3D-modellering / CAD» under egen arbeidstid for samme jobb (ikke fyll ut begge). Design er alltid med i prisen, også når egen arbeidstid ikke er det.
  - Svinnreserven skal dekke mislykkede print og deler som går i stykker (15–20 % for sett med mange små deler).
- `shared/` inneholder design og temabryter (samme tokens og `mode`-nøkkel som resten av nettstedet)

## Prinsipper

- Ren HTML, CSS og JavaScript (ES-moduler). Ingen byggesteg, ingen avhengigheter.
- Ingen backend, analyse eller tredjepartsressurser. Alt lagres i nettleserens `localStorage` (nøkler med prefiks `3dp.`).
- Delingslenker (`#estimate=…`) komprimeres med nettleserens innebygde `CompressionStream`. Kunde/mottaker utelates som standard.

## Datamodell

`schemaVersion` er 2. Versjon 1 migreres i `model.js` (`migrate`): `costScope` settes til `project` («hele oppdraget», som før), `oneTime` fylles med nuller og `profit.perUnit` får standardverdi. Gamle estimater, JSON-filer og delingslenker gir derfor samme pris som før.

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
