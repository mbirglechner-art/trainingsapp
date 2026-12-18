# Trainingsapp

Offlinefähige Web-App (PWA) fürs iPhone: Pläne, Übungskatalog, Training mit Max- und Letztwerten (errechnetes 1RM), Fortschritt.

- Läuft ohne Server: alle Daten liegen im Speicher des iPhones (IndexedDB). Backup über „Einstellungen“ → „Backup exportieren“.
- Installation: Seite in Safari öffnen → „Teilen“ → „Zum Home-Bildschirm“.
- Updates: in `sw.js` die `VERSION` erhöhen, sonst bleibt die alte Version im Offline-Speicher.

## Aufbau
- `index.html`, `css/app.css`: Oberfläche
- `js/app.js`: Logik und Bildschirme
- `js/catalog.js`: Startkatalog (77 Übungen)
- `js/pdfimport.js`: PDF-Plan-Import (WEEK n WORKOUT, DAY n …, Tabelle EXERCISE | SETS | REPS | COMMENTS)
- `js/import.js`: Excel-Import (Aufbau „DAY 1 - …“, „EXERCISE | SETS | REPS | REST | SET 1 …“, Zellen „Gewicht; Wdh.“)
- `js/db.js`: Speicher
- `sw.js`, `manifest.webmanifest`, `icons/`: Offline-Betrieb und Installation

## Quellen und Lizenzen
- Übungsbilder werden von der [free-exercise-db](https://github.com/yuhonas/free-exercise-db) geladen (Texte gemeinfrei, Bildlizenz laut Projekt ungeklärt, daher nur private Nutzung). Die Bilder liegen nicht in diesem Repository.
- PDF-Import: [pdf.js](https://mozilla.github.io/pdf.js/) 4.10.38 (Legacy-Build), Apache-2.0 (`vendor/pdf*.mjs`)
- Excel-Import: [SheetJS](https://sheetjs.com) 0.18.5, Apache-2.0 (`vendor/`). Diese Version hat bekannte Schwachstellen beim Lesen manipulierter Dateien; die App liest nur eigene Dateien.
