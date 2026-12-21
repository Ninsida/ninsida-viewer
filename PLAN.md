# Ninsida 3D-Viewer – Plan

18.12.2026 · Sinan Özcan
(Übertragen aus „Ninsida 3D-Viewer – Plan.pdf“)

## Ziel und Rahmen

Du baust dir einen privaten Web-Viewer, in dem du deine 3D-Modelle vor dem Druck prüfst: Schnitt, Explosionsansicht, realistisches Lampenlicht, Messen, Filamentvorschau, Druckcheck und AR am Handy. Er ist dein eigenes Werkzeug, kein Kunden-Shop, und du baust ihn Schritt für Schritt mit Claude Code.

| Thema | Entscheidung |
|---|---|
| Zweck | Eigenes Prüfwerkzeug vor dem Drucken |
| Dateien | Bambu-Studio-3MF, einzelne STL-Dateien, KI-generierte Modelle |
| Speicherung | Online-Bibliothek: am Mac hochladen, am Handy öffnen |
| Zugriff und Kosten | Privat mit Login, nur kostenlose Dienste |
| Lampenlicht | Realistisch: Licht scheint durch das Filament, Schatten und Muster an Wand und Boden |
| Lichtquelle | Automatischer Vorschlag, den du von Hand verschiebst. Sie sitzt nicht automatisch in der Mitte. |
| Explosionsansicht | Mehrere STLs als Baugruppe laden und einteilige Modelle im Viewer zerlegen |
| Extras | Maße messen, Farbe und Filament wechseln, AR am Handy |
| Druckcheck | Überhänge, Wandstärke, Passung und Toleranz zwischen Teilen |
| Umsetzung | Du mit Claude Code, als Lernprojekt in Phasen |
| Vorwissen | Kaum JavaScript, daher ein einfacher Tech-Stack ohne Framework |

## Architektur und Tech-Stack

Die ganze Rechenarbeit passiert im Browser mit Three.js, nur Dateien und Einstellungen liegen online. Dafür brauchst du keinen eigenen Server und bleibst bei 0 €.

```
Alles rechnet im Browser, Supabase speichert privat

Deine Modelle        Web-App im Browser (GitHub Pages)          Supabase (privat)
┌────────────┐       ┌──────────────────────────────────┐       ┌──────────────────┐
│ Bambu 3MF  │─Upload→ Bibliothek & Upload              │←─────→│ Login            │
│ STL-Dateien│       │            ↓                      │       │ Dateispeicher    │
│ KI-Modelle │       │ Viewer-Kern (Three.js)            │       │   1 GB kostenlos │
└────────────┘       │ Szene, Kamera, Teile, Materialien │       │ Datenbank        │
                     │                                   │       │   Lichtquellen,  │
                     │ Werkzeug-Module, die den Kern nutzen:     │   Teile, Notizen │
                     │ Schnitt · Explosion · Lampenlicht │       └──────────────────┘
                     │ Messen · Filament · Druckcheck    │
                     │ Fotomodus · AR-Export ────────────┼──→ Handy-AR (iPhone oder Android)
                     └──────────────────────────────────┘
```

Deine Dateien gehen über die Bibliothek in Supabase. Der Viewer-Kern lädt sie, und alle Werkzeuge arbeiten direkt im Browser darauf.

### Bausteine

| Baustein | Wofür | Warum diese Wahl |
|---|---|---|
| Vite + reines JavaScript | Projekt-Gerüst, lokaler Entwicklungsserver auf dem Mac | Kein Framework wie React nötig, weniger Neues auf einmal |
| Three.js | 3D-Szene, Kamera, Licht, Materialien, Schnittebenen, STL- und 3MF-Loader | Standard für 3D im Browser, riesige Beispielsammlung |
| three-mesh-bvh | Schnelle Strahl- und Abstandsberechnung | Grundlage für Messen, Wandstärke und Passung |
| three-bvh-csg | Modelle an einer Ebene in Teile schneiden | Für „Im Viewer zerlegen“ |
| three-gpu-pathtracer | Fotomodus mit physikalisch korrektem Licht | Rendert Licht durch transluzentes Filament deutlich echter als Echtzeit |
| model-viewer | AR-Knopf am Handy | Öffnet AR auf iPhone und Android ohne eigene App |
| Supabase | Login, Dateispeicher, Datenbank für Einstellungen | Alles in einem Dashboard, kostenloser Plan, JavaScript-Bibliothek |
| GitHub Pages | Hosting der App | Kennst du schon von deiner Ninsida-Linkseite |

Three.js hat einen eingebauten 3MF-Loader, der aber Bambu-Studio-Projekte nicht direkt liest. Mehr dazu unter Risiken.

### Hosting: zwei kostenlose Wege

| | Supabase + GitHub Pages (Empfehlung zum Start) | Cloudflare R2 + Pages |
|---|---|---|
| Speicher | 1 GB | 10 GB pro Monat |
| Max. Dateigröße | 50 MB pro Datei | Größer möglich |
| Login | Eingebaut (Supabase Auth) | Separat einrichten, z. B. Cloudflare Access |
| Haken | Projekt pausiert nach 7 Tagen ohne Nutzung, im Dashboard wieder starten | Mehr Einrichtung, Upload über eigene Worker-Funktion |
| Für Einsteiger | Einfacher | Schwerer |

Start mit Supabase. Erst wenn 1 GB oder 50 MB pro Datei zu knapp werden, ziehen die Dateien zu Cloudflare R2 um.

### Datenmodell (eine Tabelle reicht am Anfang)

| Feld | Inhalt |
|---|---|
| name, typ | z. B. „Wellenlampe“, Typ Lampe, Teil, Baugruppe |
| dateien | Liste der hochgeladenen 3MF/STL-Dateien |
| teile | Name, Farbe, Filament und Explosionsrichtung pro Teil |
| lichtquellen | Position, Art, Lichtfarbe in Kelvin, Helligkeit |
| schnitte | Gespeicherte Schnittebenen |
| notizen, vorschaubild | Freitext und Screenshot für die Bibliotheksübersicht |

## Funktionen im Detail

Alle Funktionen hängen an einem gemeinsamen Viewer-Kern und werden als eigene Module gebaut. So kannst du jedes einzeln lernen, testen und später erweitern.

### Grundansicht
- Drehen, zoomen und verschieben mit Maus und Touch (OrbitControls)
- Druckbett als Raster darunter, wählbar für A1 mini oder A2L
- Feste Ansichten: oben, vorne, seitlich, isometrisch
- Teileliste: jedes Teil ein- und ausblenden, umbenennen, isolieren
- Drahtgitter- und Röntgenmodus, um ins Innere zu sehen

### Schnitt
- Schnittebene entlang X, Y oder Z per Schieberegler verschieben
- Ebene frei drehen mit einem Griff im Modell
- Gefüllte Schnittfläche, damit Wandstärken im Schnitt sichtbar sind (Three.js-Beispiel „clipping stencil“)
- Mehrere Schnitte als Preset speichern, z. B. „Deckel-Passung“

### Explosionsansicht
- **Baugruppe:** Mehrere STL-Dateien oder die Objekte einer 3MF werden als ein Modell geladen.
- **Im Viewer zerlegen:** Du setzt eine Schnittebene, der Viewer trennt das Modell dort in zwei Teile. Die Originaldatei bleibt unverändert.
- Ein Regler von 0 bis 100 % zieht die Teile auseinander, entweder strahlenförmig vom Mittelpunkt oder entlang einer Achse.
- Richtung und Abstand lassen sich pro Teil anpassen und speichern.

### Lampenlicht (realistisch)
- **Echtzeit-Modus:** Filament als transluzentes Material, eine Punktlichtquelle mit Schatten, dazu Wand und Boden in einem einfachen Raum. Durchbrochene Lampenschirme werfen ihr Muster an die Wand.
- **Tag/Nacht:** Raumlicht herunterdrehen, damit nur die Lampe leuchtet
- **Fotomodus:** Der Pathtracer rechnet einige Sekunden und zeigt, wie Licht wirklich durch dünne und dicke Stellen scheint. Das Bild lässt sich speichern.
- **Lichtquelle setzen:** Der Viewer sucht per Strahlentest einen freien Punkt im Inneren und schlägt ihn vor, du verschiebst ihn mit einem Griff an die echte Position der Fassung. Die Position wird pro Modell gespeichert.
- Lichtfarbe in Kelvin (warm bis kalt) und Helligkeit einstellbar, mehrere Lichtquellen pro Lampe möglich

### Messen
- Außenmaße (Breite, Tiefe, Höhe in mm) immer sichtbar
- Punkt-zu-Punkt-Messung per Klick, rastet auf Kanten und Ecken ein
- Abstand zwischen zwei Flächen, z. B. Innendurchmesser für eine Fassung

### Farbe und Filament
- Voreinstellungen für Matt, Silk, Transluzent und PETG
- Eigene Farben per Farbcode, zum Beispiel deine echten Filamentrollen als Liste
- Farbe pro Teil zuweisen, Mehrfarben-Teile aus der 3MF werden übernommen, wo möglich

### Vasenmodus
_Ergänzt am 21.12.2026 auf Wunsch._
- Schalter pro Teil: zeigt ein massives Teil als dünne Hülle mit Boden, oben offen, so wie es im Vasenmodus gedruckt wird
- Wandstärke (Start 0,8 mm) und Bodenstärke (Start 0,6 mm) einstellbar

### Druckansicht (so sieht es ungefähr gedruckt aus)
_Ergänzt am 21.12.2026 auf Wunsch._
- Umschalter zwischen „Modell“ (glatt) und „Gedruckt“
- Sichtbare Schichtlinien mit wählbarer Schichthöhe (z. B. 0,08 bis 0,28 mm), waagerecht zur Druckrichtung
- Glanz und Farbe passend zum Filament (Matt, Silk, Transluzent, PETG)
- Ist eine Annäherung: Naht, Stützreste, Fäden und Füllung hängen vom Slicer ab und werden nicht berechnet

### Druckcheck
- **Überhänge:** Flächen, die steiler als ein Grenzwinkel überhängen, werden rot eingefärbt. Der Grenzwinkel ist einstellbar (üblich sind 45°), die Druckrichtung drehbar.
- **Wandstärke:** Eine Farbkarte zeigt dünne Stellen unter einem einstellbaren Mindestwert. Bei Lampen ist sie zugleich eine Vorschau, wo mehr Licht durchkommt.
- **Passung und Toleranz:** Zwei Teile auswählen, der Viewer zeigt den kleinsten Abstand mit Ampelfarbe. Die Schwellwerte stellst du nach deinen Testdrucken ein.

### AR am Handy
- Ein Knopf in der Bibliothek erzeugt aus dem Modell eine GLB-Datei und öffnet sie in model-viewer.
- Auf dem iPhone öffnet sich AR Quick Look, auf Android der Scene Viewer.
- Das Modell erscheint in Originalgröße im Raum. Farbe und Filament werden übernommen, das Lampenlicht nicht.

## Phasenplan mit Lernschritten

Neun Phasen, jede endet mit etwas, das du wirklich benutzen kannst. Erst lokal auf dem Mac, ab Phase 7 online. Jede Phase ist ein eigener Auftrag an Claude Code: Lass dir jeden neuen Code-Teil erklären, bevor du weitermachst.

1. **Phase 0 – Gerüst und erster Würfel**
   - Lernen: Terminal, Node.js, Vite, Git und GitHub, Aufbau einer Three.js-Szene (Szene, Kamera, Renderer, Licht)
   - Fertig, wenn ein drehbarer Würfel im Browser läuft und der Code auf GitHub liegt
2. **Phase 1 – STL laden und ansehen**
   - Lernen: Dateien per Drag-and-drop einlesen, STLLoader, OrbitControls, Druckbett-Raster
   - Fertig, wenn du eine eigene STL hineinziehst und sie von allen Seiten anschauen kannst
3. **Phase 2 – 3MF und Baugruppen**
   - Lernen: ZIP-Dateien im Browser entpacken, XML lesen, Objekte gruppieren, Teileliste bauen
   - Fertig, wenn eine echte Bambu-Studio-3MF und mehrere STLs als Baugruppe mit Teileliste erscheinen
4. **Phase 3 – Schnitt und Messen**
   - Lernen: Clipping Planes, Schnittflächen füllen, Raycasting, three-mesh-bvh
   - Fertig, wenn du per Schieberegler schneidest und Abstände in mm misst
5. **Phase 4 – Explosionsansicht**
   - Lernen: Vektoren und Mittelpunkte, Animation, three-bvh-csg zum Zerteilen
   - Fertig, wenn eine Baugruppe auseinanderfährt und ein einteiliges Modell zerlegt werden kann
6. **Phase 5 – Filament und Lampenlicht (Echtzeit)**
   - Lernen: Materialien (MeshPhysicalMaterial), Licht und Schatten, Griffe zum Verschieben (TransformControls)
   - Fertig, wenn eine Lampe nachts leuchtet, ihr Muster an die Wand wirft und du die Lichtquelle verschieben kannst
   - Dazu: Vasenmodus-Schalter pro Teil (ergänzt am 21.12.2026)
   - Dazu: Druckansicht mit Schichtlinien (ergänzt am 21.12.2026). Fertig, wenn du zwischen „Modell“ und „Gedruckt“ umschalten kannst
7. **Phase 6 – Druckcheck**
   - Lernen: Flächennormalen, eigene Einfärbung pro Fläche, Rechenarbeit in einen Web Worker auslagern
   - Fertig, wenn Überhänge, dünne Wände und zu enge Passungen farbig markiert sind
8. **Phase 7 – Online-Bibliothek**
   - Lernen: Supabase einrichten, Login, Datei-Upload, Daten speichern und laden, Deploy auf GitHub Pages
   - Fertig, wenn du am Mac hochlädst, dich am Handy einloggst und dort dieselben Modelle mit gespeicherten Einstellungen siehst
9. **Phase 8 – AR und Fotomodus**
   - Lernen: GLB exportieren, model-viewer einbinden, three-gpu-pathtracer
   - Fertig, wenn ein Modell auf dem Handy in AR auf dem Tisch steht und der Fotomodus ein realistisches Lampenbild speichert

Tipp für Claude Code: Leg im Projekt eine CLAUDE.md an mit Ziel, Tech-Stack, deinem Lernstand und der Regel „erkläre jeden neuen Begriff“. Dann weiß jede Sitzung, wo ihr steht.

## Risiken und Stolpersteine

Das größte Risiko ist das Bambu-3MF-Format. Deshalb kommt es schon in Phase 2 und wird mit deinen echten Dateien getestet.

| Risiko | Was passiert | Gegenmittel |
|---|---|---|
| Bambu-3MF lädt nicht | Bambu Studio speichert standardmäßig mit der 3MF Production Extension, die der Three.js-Loader nicht unterstützt | Eigenen kleinen Entpacker schreiben, der die verteilten Modelldateien zusammenführt (gute Lernaufgabe), oder das npm-Paket three-mf, das die Extension unterstützt. Notlösung: in Bambu Studio als STL exportieren |
| Riesige KI-Modelle | Millionen Dreiecke machen Viewer und Handy langsam, Dateien über 50 MB passen nicht in Supabase Free | Beim Upload vereinfachen (Mesh-Reduktion) und komprimiert speichern, Original lokal behalten |
| Langsame Berechnungen | Wandstärke und Passung auf großen Modellen frieren die Seite ein | Berechnung in einem Web Worker, Fortschrittsbalken, Ergebnis speichern |
| Lampenlicht wirkt unecht | Echtzeit-Licht durch dünnes Filament ist nur eine Annäherung | Fotomodus mit Pathtracer für die echte Beurteilung, Echtzeit nur zum Einstellen |
| AR zeigt kein Licht | Quick Look und Scene Viewer übernehmen keine Lampenbeleuchtung | AR für Größe und Farbe im Raum nutzen, Licht im Viewer prüfen |
| Supabase pausiert | Nach 7 Tagen ohne Nutzung schläft das Projekt ein | Im Dashboard mit einem Klick starten, oder später zu Cloudflare wechseln |
| Zu viel auf einmal | Neun Phasen mit vielen neuen Begriffen | Jede Phase erst abschließen und benutzen, bevor die nächste beginnt |

## Offene Fragen

- [ ] Welches Handy nutzt du für AR, iPhone oder Android?
- [ ] Welche Lichtquellen kommen in deinen Lampen vor: E27- oder E14-Birne, LED-Streifen, LED-Kerze, mehrere pro Lampe? (Bekannt aus der LUMO-Datei: E27, LED A60, max. 7 W, warmweiß. Im Viewer wählbar: E27, E14, LED-Modul, LED-Kerze, bis zu 4 gleichzeitig)
- [ ] Welche Filamente hast du da (Hersteller, Farbe, Matt/Silk/transluzent)? Daraus wird die Filamentliste. (Eigene Rollen trägst du im Panel „Druck“ ein)
- [x] Ab welcher Wandstärke und welchem Passungsspiel sind deine Drucke bisher gut geworden? Das werden die Startwerte im Druckcheck. → **Wand mindestens 0,8 mm, Spiel mindestens 0,3 mm**
- [x] Hosting endgültig: Start mit Supabase wie empfohlen, oder gleich Cloudflare? → **Supabase + GitHub Pages**
- [x] Name für den Viewer (z. B. für Repo und Tab-Titel)? → **ninsida-viewer**

## Quellen

- Bambu Lab Wiki: 3MF-Kompatibilität
- three.js Forum: 3MF Production Extension nicht unterstützt
- three-mf (npm)
- Supabase Preise, Supabase Dateilimits
- Cloudflare R2 Preise
- three-gpu-pathtracer
