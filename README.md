# Stremio SledujTeto.cz Addon

Stremio addon pre sledovanie videí zo stránky sledujteto.cz.

## Inštalácia

1. Nainštaluj závislosti:
```bash
npm install
```

2. Spusti addon:
```bash
npm start
```

3. Pridaj addon do Stremio:
   - Otvor Stremio
   - Choď do Nastavenia > Addony
   - Klikni na "Community Addons" alebo použi URL:
   ```
   http://localhost:7000/manifest.json
   ```

## Konfigurácia

Addon beží štandardne na porte 7000. Pre zmenu portu nastav premennú prostredia:

```bash
PORT=8080 npm start
```

## Funkcie

- Vyhľadávanie filmov a seriálov
- Katalóg s najnovším obsahom
- Streamovanie videí priamo v Stremio

## Štruktúra projektu

```
stremio-sledujteto/
├── index.js          # Hlavný súbor addonu
├── lib/
│   └── scraper.js    # Web scraping modul
├── package.json
└── README.md
```

## Nasadenie (Deployment)

Pre verejné nasadenie môžeš použiť služby ako:
- Heroku
- Railway
- Render
- VPS server

Príklad pre Heroku:
```bash
heroku create stremio-sledujteto
git push heroku main
```

## Poznámky

- Addon vyžaduje Node.js 14 alebo novší
- Niektoré videá môžu vyžadovať prihlásenie na sledujteto.cz
- Stránka môže zmeniť štruktúru, čo môže vyžadovať aktualizáciu scrapera

## Licencia

MIT
