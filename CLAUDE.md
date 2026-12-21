# ninsida-viewer

Privater Web-Viewer, um eigene 3D-Druck-Modelle (Bambu-3MF, STL, KI-Modelle) vor dem Druck zu prüfen.
**Die Grundlage für alles ist [PLAN.md](PLAN.md) – zuerst komplett lesen.** Wer vom Plan abweichen will, fragt vorher.

## Über den Nutzer
- Anfänger, kann kaum JavaScript, arbeitet auf einem Mac.
- Immer auf Deutsch antworten.

## Arbeitsregeln
- Nach dem Phasenplan in PLAN.md vorgehen, immer nur **eine** Phase. Am Ende einer Phase stoppen und warten, bis der Nutzer „weiter“ sagt.
- Jeden neuen Begriff und jede neue Datei in 1–2 einfachen Sätzen erklären, **bevor** sie angelegt wird.
- In kleinen Schritten arbeiten und nach jedem Schritt sagen, wie man ihn im Browser testet.
- Bevor etwas installiert oder ein Befehl ausgeführt wird, kurz sagen, was er tut.
- Code einfach halten, mit deutschen Kommentaren. Jedes Modul bekommt eine eigene Datei unter `src/`.
- Nach jedem fertigen Schritt ein Git-Commit mit verständlicher Nachricht.
- Wenn unter „Offene Fragen“ in PLAN.md etwas für die aktuelle Phase wichtig ist: nachfragen statt raten.

## Tech-Stack
- **Vite** + reines JavaScript (kein Framework) – Gerüst und lokaler Entwicklungsserver
- **Three.js** – 3D-Szene, Kamera, Licht, Materialien, Loader
- Später: three-mesh-bvh, three-bvh-csg, three-gpu-pathtracer, model-viewer
- **Supabase** (Login, Dateien, Datenbank) und **GitHub Pages** (Hosting) ab Phase 7

## Projekt-Hinweise
- Der Ordner heißt `ninsida-viewer.nosync`: Die Endung `.nosync` sorgt dafür, dass iCloud ihn nicht synchronisiert
  (iCloud würde sonst die vielen Dateien in `node_modules` und `.git` hoch- und wieder auslagern). Die Sicherung läuft über GitHub.
- Entwicklungsserver starten: `npm run dev` → im Browser http://localhost:5173 öffnen.

## Lernstand
_Wird am Ende jeder Phase aktualisiert._

- **Aktuelle Phase:** 7 – Online-Bibliothek (angefangen: Code fertig und gegen einen Nachbau getestet)
- **Phase 7, noch zu tun:** Nutzer legt Supabase-Projekt an und führt `supabase/einrichtung.sql` aus → URL und publishable key in `src/supabase-daten.js` → echt testen → GitHub Pages (Vite `base` nicht vergessen) → am Handy testen
- **Dateien neu in Phase 7:** `src/online.js` (Supabase), `src/bibliothek.js` (Fenster), `src/supabase-daten.js` (öffentliche Projektdaten, niemals secret key), `supabase/einrichtung.sql` (Tabelle, Speicher, RLS-Regeln)
- **Bekannt:** Zerlegte Stücke werden nicht gespeichert, nur das Original. Filamentliste und Druckbett bleiben pro Browser.
- **Phase 6:** ✅ abgeschlossen
- **Phase 6 gelernt:**
  - Flächennormale: Pfeil senkrecht aus der Fläche; zeigt er schräg nach unten, ist es ein Überhang
  - Farbe pro Eckpunkt (`vertexColors`): Aus Messwerten wird eine Farbkarte
  - Web Worker: rechnet im Hintergrund, Austausch nur über Nachrichten mit Zahlen
- **Dateien neu in Phase 6:** `src/druckcheck.js` (Panel „Check“, Farben), `src/druckcheck-worker.js` (Rechnung)
- **Bekannt:** Wandstärke zählt bei Wänden waagerecht (Linienbreite), Kanten und Gewindespitzen sind ausgenommen. Bei Gewinden zeigt die Passung den Abstand senkrecht zur Flanke, der ist kleiner als das radiale Spiel in OpenSCAD (0,3 radial ≈ 0,15 an der Flanke). Brücken werden als Überhang markiert.
- **Phase 5:** ✅ abgeschlossen
- **Phase 5 gelernt:**
  - Material: Farbe, Rauheit, Glanz (`MeshPhysicalMaterial`); Shader: kleines Programm pro Pixel, malt die Schichtlinien
  - Tone Mapping: zu helles Licht sanft in den darstellbaren Bereich drücken, wie eine Kamera
  - Punktlicht und Shadow Map: Was die Lampe nicht „sieht“, liegt im Schatten; so entstehen die Wandmuster
  - Lichtweg: Millimeter Filament × Dichte zwischen Lampe und Punkt, daraus folgt das Glühen (`lichtweg.js`)
  - TransformControls: Pfeile zum Verschieben der Lampe
- **Dateien neu in Phase 5:** `src/vasenmodus.js`, `src/druck.js` (Panel „Druck“), `src/filament.js`, `src/druck-material.js` (Shader), `src/lampe.js` (Panel „Licht“), `src/lichtweg.js`, `src/raum.js`, `src/speicher.js` (localStorage), `src/bvh.js`
- **Bekannt:** Lampenlicht ist eine Annäherung, Dichte und Streuung der Filamente sind Schätzwerte (ARTEN in `filament.js`, STREUUNG in `lichtweg.js`). Bei verdecktem Browserfenster rechnet und zeichnet der Browser gebremst.
- **Phase 4:** ✅ abgeschlossen
- **Phase 4 gelernt:**
  - Vektor: Pfeil mit Richtung und Länge; jedes Teil hat einen als Weg bei 100 %, der Regler bestimmt den Anteil
  - Mittelpunkt: Pfeil vom Mittelpunkt des Modells zum Mittelpunkt des Teils = strahlenförmige Richtung
  - Animation: in jedem Bild ein Stück weiter, mit sanftem Anfahren und Abbremsen
  - CSG (three-bvh-csg): mit Körpern rechnen, „Modell UND Quader“ und „Modell MINUS Quader“ ergeben zwei Stücke
- **Dateien neu in Phase 4:** `src/explosion.js`, `src/zerlegen.js`
- **Noch offen:** Richtung/Weg pro Teil dauerhaft speichern kommt mit der Datenbank in Phase 7 (Feld `teile`)
- **Bekannt:** Modelle mit Löchern oder überlappenden Körpern lassen sich nicht überall zerlegen (Meldung im Viewer). Sehr feine Modelle (über 200.000 Dreiecke) brauchen beim Zerlegen einige Sekunden.
- **Phase 3 gelernt:**
  - Clipping Plane: eine Ebene (Richtung + Abstand), alles auf der einen Seite wird nicht gezeichnet; die Datei bleibt unverändert
  - Stencil Buffer: Schablone, mit der die Schnittfläche nur dort gefüllt wird, wo Material ist
  - Raycasting: Strahl von der Kamera durch den Mauszeiger, der Treffer ist der Messpunkt
  - three-mesh-bvh: sortiert Dreiecke in Kisten vor, damit Strahlen schnell sind
  - Normale: Richtung, in die eine Fläche zeigt; damit misst „Fläche zu Fläche“ senkrecht zur Fläche
  - `localStorage`: kleiner Speicher im Browser, merkt sich die Bett-Wahl
- **Dateien neu in Phase 3:** `src/schnitt.js`, `src/messen.js`, `src/masse.js`, `src/bett-wahl.js`
- **Noch offen:** Schnitte als Preset speichern kommt mit der Datenbank in Phase 7 (Feld `schnitte`)
- **Bekannt:** Modelle für den Vasenmodus (z. B. LUMO-Schirm) sind in der STL massiv, die 0,8-mm-Wand macht erst der Slicer. Dafür gibt es den Vasenmodus-Schalter im Panel „Druck“.
- **Phase 2:** ✅ abgeschlossen
- **Phase 2 gelernt:**
  - 3MF = ZIP-Datei; entpacken mit fflate (steckt in Three.js: `three/examples/jsm/libs/fflate.module.js`)
  - XML lesen mit `DOMParser`, Elemente finden mit `getElementsByTagName`, Werte mit `getAttribute`
  - Bambu-Aufbau: `3D/3dmodel.model` → `<build><item>` → `<object>` → `<component p:path=…>` → Form in `3D/Objects/*.model`
  - Namen und Teil-Art (normal_part, modifier_part …) in `Metadata/model_settings.config`; Drucker in `project_settings.config`
  - Transformationsmatrix: 12 Zahlen für Verschieben/Drehen/Skalieren; Matrizen nacheinander anwenden = multiplizieren
  - Baugruppe = THREE.Group: Teile behalten ihre Lage zueinander, nur die Gruppe wird aufs Bett gestellt
  - `traverse()` geht alle Kinder einer Gruppe durch; `visible` blendet ein Teil aus
- **Dateien neu in Phase 2:** `src/baugruppe.js`, `src/teileliste.js`, `src/dreimf-laden.js`; `testdateien/` (nicht im Repo)
- **Bekannt:** Objekte auf weiteren Bambu-Platten liegen versetzt daneben (Platten-Koordinaten). Einzeln exportierte STLs liegen übereinander, wenn sie am selben Nullpunkt exportiert wurden.
- **Phase 1:** ✅ abgeschlossen
- **Phase 1 gelernt:**
  - OrbitControls: Kamera mit Maus/Touch um einen Zielpunkt drehen, zoomen, verschieben; `update()` in jeder Animationsrunde
  - Achsen: Three.js hat Y oben, STL/3D-Druck hat Z oben → Geometrie beim Laden um -90° um X kippen
  - Bounding Box: kleinste umschließende Kiste, um ein Modell mittig aufs Bett zu stellen und die Kamera einzupassen
  - Drag-and-drop: `dragover`/`drop`-Ereignisse, `preventDefault()`, Datei mit `arrayBuffer()` lesen
  - `async`/`await`: auf etwas warten, das dauert (Datei lesen), ohne die Seite einzufrieren
  - Speicher freigeben mit `dispose()`, wenn ein Modell ersetzt wird
- **Dateien neu in Phase 1:** `src/steuerung.js` (Kamera-Steuerung + einpassen), `src/druckbett.js` (A1 mini 180 mm, A2L 330 mm, „Aus“), `src/datei-eingang.js` (Ziehen + Knopf), `src/stl-laden.js` (STL → Mesh auf dem Bett)
- **Testdateien:** LUMO-Teile in `../modelle/04_lampen/01_LUMO_retro_pilzlampe/stl/` (Schirm 285 mm → passt nur auf A2L)
- **Phase 0:** ✅ abgeschlossen
- **GitHub:** öffentliches Repo https://github.com/Ninsida/ninsida-viewer (Remote `origin`, Branch `main`). Hochladen mit `git push`.
- **Phase 0 gelernt:**
  - Terminal-Befehle: `npm install` (Pakete holen), `npm run dev` (Entwicklungsserver starten), `git commit` (Zwischenstand speichern)
  - Node.js/npm: `package.json` listet die Pakete (vite, three), `node_modules/` enthält sie
  - Vite: liefert `index.html` + `src/` unter http://localhost:5173 aus und lädt bei Änderungen neu
  - Three.js-Grundaufbau: Szene, Kamera, Renderer, Licht, Mesh (= Geometrie + Material), Animationsschleife
  - Module: Jede Datei exportiert Funktionen (`export`), `main.js` holt sie mit `import`
- **Dateien:** `src/szene.js` (Viewer-Kern), `src/wuerfel.js` (Testwürfel), `src/main.js` (Start), `src/style.css`
- **Werkzeuge vorhanden:** Node v26, npm 11, Git 2.54, GitHub-CLI `gh` (angemeldet als Ninsida)
