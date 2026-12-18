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

- **Aktuelle Phase:** 0 – Gerüst und erster Würfel ✅ abgeschlossen. Nächste: Phase 1 – STL laden und ansehen
- **GitHub:** öffentliches Repo https://github.com/Ninsida/ninsida-viewer (Remote `origin`, Branch `main`). Hochladen mit `git push`.
- **Phase 0 gelernt:**
  - Terminal-Befehle: `npm install` (Pakete holen), `npm run dev` (Entwicklungsserver starten), `git commit` (Zwischenstand speichern)
  - Node.js/npm: `package.json` listet die Pakete (vite, three), `node_modules/` enthält sie
  - Vite: liefert `index.html` + `src/` unter http://localhost:5173 aus und lädt bei Änderungen neu
  - Three.js-Grundaufbau: Szene, Kamera, Renderer, Licht, Mesh (= Geometrie + Material), Animationsschleife
  - Module: Jede Datei exportiert Funktionen (`export`), `main.js` holt sie mit `import`
- **Dateien:** `src/szene.js` (Viewer-Kern), `src/wuerfel.js` (Testwürfel), `src/main.js` (Start), `src/style.css`
- **Werkzeuge vorhanden:** Node v26, npm 11, Git 2.54, GitHub-CLI `gh` (angemeldet als Ninsida)
