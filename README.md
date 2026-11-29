# SHIROI KAGE – Weißer Schatten 白い影

Ein **rundenbasiertes Horror-RPG im Anime-Stil** für den Browser – spielbar auf **PC** und **iPhone**.
Original-Prototyp: eigene Welt, eigene Figuren, eigene Geschichte.

Drei Freunde suchen in einem verlassenen Bergsanatorium nach Yuki, die dort ihrer verschollenen kleinen Schwester Hana auf der Spur war.

## Features

- **Erkundung im Survival-Horror-Stil**: 3D-Räume mit festen, filmischen Kamerawinkeln, Taschenlampe mit Echtzeitschatten, flackerndes Licht, Nebel, Filmkorn
- **Nahtlose 3D-Figuren mit Skelett**: Jede Figur ist ein einziger, durchgehender Körper (weich verschmolzene Formen wie beim digitalen Modellieren), Kleidung und Frisuren sind modelliert, ein Skelett verformt die Haut bei Bewegungen (Skinning). Anime-Gesichter, realistische Proportionen.
- Die Figuren werden beim ersten Start im Hintergrund (Web Worker) berechnet und danach im Browser zwischengespeichert
- **Rundenbasierte Kämpfe** mit Zugreihenfolge nach Tempo: schnelle Aktionen bringen dich früher wieder dran, die nächsten 8 Züge sind immer sichtbar
- **Furcht-System**: Schrecken, Schreie und gefallene Freunde erhöhen die Furcht – bei 100 droht Panik (Züge fallen aus). Seelenlaternen, Yukis *Reinigung* und Beruhigungsmittel helfen.
- **Knappe Ressourcen**: Kaitos Pistole ist stark, Munition aber selten
- 3 spielbare Figuren mit eigenen Techniken, 5 Gegnertypen mit Schwächen (Feuer/Heilig), Bosskampf mit zweiter Phase
- Rätsel mit Schlüsseln, Dokumente zum Lesen, Stufenaufstiege
- **Speichersystem**: 3 Speicherplätze an Seelenlaternen (sichere Räume), dazu Export und Import als `.json`-Datei (Spielstand zwischen PC und iPhone übertragen)
- **Prozeduraler Sound** (WebAudio): Ambient-Drones, Kampfmusik, Effekte – keine Audiodateien
- **PWA**: auf dem iPhone über *Teilen → Zum Home-Bildschirm* im Vollbild spielbar, auch offline

## Starten

```bash
npm start
# → http://localhost:8080
```

Keine Abhängigkeiten nötig (Three.js liegt unter `vendor/`). Der Server zeigt beim Start die WLAN-Adresse für das iPhone an.
Jeder statische Webserver funktioniert ebenfalls (z. B. GitHub Pages). Wegen der ES-Module nicht direkt per `file://` öffnen.

## Steuerung

| | PC | iPhone |
|---|---|---|
| Bewegen | WASD / Pfeiltasten | Joystick links |
| Rennen | Shift | Joystick ganz ausziehen |
| Untersuchen / OK | E / Enter / Leertaste | Ⓐ |
| Zurück | Esc / Q | Ⓑ |
| Menü | Tab / M | ☰ |

In Menüs und im Kampf kann alles direkt angetippt oder angeklickt werden. Querformat wird auf dem Handy empfohlen.

## Projektstruktur

```
index.html            Einstieg, UI-Gerüst
css/style.css         UI, Kampf-HUD, Touch-Steuerung, responsive Layouts
js/main.js            Spielablauf, Story-Szenen, Menüs, Titel
js/world.js           3D-Räume, feste Kameras, Kollision, Gegner-KI
js/rooms.js           Raumdaten (Requisiten, Türen, Items, Gegner, Kameras)
js/battle.js          Kampfsystem, Zugreihenfolge, Effekte
js/char-design.js     Figuren-Design: Skelett, Körper, Kleidung, Frisuren
js/sdf.js             Modellier-Werkzeug: Formen verschmelzen, Oberfläche erzeugen, Skinning-Gewichte
js/characters.js      Figuren zusammensetzen (Skelett, Material, Gesicht), Vorberechnung + Cache
js/model-worker.js    Web Worker für die Vorberechnung
js/models.js          Puppe, Hund und Anbauten des Endgegners
js/toon.js            Texturen, Animation der Figuren
js/data.js            Figuren, Techniken, Gegner, Gegenstände, Dokumente
js/ui.js              Dialoge, Menüs (Touch + Tastatur), Porträts
js/audio.js           Prozeduraler Sound
js/save.js            Speicherplätze, Export/Import
js/input.js           Tastatur und virtueller Joystick
sw.js                 Service Worker (Offline)
viewer.html           Modell-Viewer: alle Figuren und Gegner aus der Nähe ansehen (/viewer.html)
```
