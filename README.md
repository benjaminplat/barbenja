# BarBenja

Persoonlijke trainingsapp: Push → Pull → Legs als wachtrij, paused bankdrukblok op basis van je 1RM,
dubbele progressie voor de rest, snel loggen in de sportschool. Werkt offline en staat als webapp op het
beginscherm van je telefoon.

## Opzet

- Statische webapp zonder build: `index.html`, `styles.css`, `js/` (ES-modules), `sw.js`, `manifest.webmanifest`.
- Data staat op de telefoon (IndexedDB); backup via **Instellingen → Backup maken** (JSON).
- Optioneel cloud-sync naar je eigen Supabase-project (`js/sync.js`, opzet in [supabase/README.md](supabase/README.md)):
  elke wijziging gaat ook naar de cloud en komt terug op elk apparaat; samenvoegen met "nieuwste wint",
  er wordt nooit iets gewist.
- Geen persoonsgegevens of sleutels in de code (de test bewaakt dat); strenge CSP in `index.html`.

## Lokaal draaien en testen

```bash
python -m http.server 8765 --bind 127.0.0.1   # open http://127.0.0.1:8765
node --test tests/                            # trainingslogica + versiecheck
python tools/maak_iconen.py                   # iconen opnieuw maken
```

## Nieuwe versie uitbrengen

1. Verhoog `VERSIE` in **zowel** `sw.js` als `js/versie.js` (de test controleert dat ze gelijk zijn).
2. Nieuw JS-bestand? Zet het ook in de lijst `BESTANDEN` in `sw.js` (ook dat controleert de test).
3. Push naar `main`; GitHub Pages zet hem live. De app toont daarna "Nieuwe versie beschikbaar".
