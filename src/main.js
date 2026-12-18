// main.js – Startpunkt der App.
// Vite lädt diese Datei, sobald die Seite (index.html) geöffnet wird.
// Hier stecken wir die einzelnen Module zusammen.

import { erstelleSzene } from './szene.js';
import { erstelleWuerfel } from './wuerfel.js';

// Das HTML-Element, in das die 3D-Szene gezeichnet wird
const container = document.querySelector('#viewer');

// Viewer-Kern aufbauen
const { szene, kamera, renderer } = erstelleSzene(container);

// Testwürfel (30 mm) in die Szene legen
const wuerfel = erstelleWuerfel(30);
szene.add(wuerfel);

// ANIMATIONSSCHLEIFE: Der Browser ruft diese Funktion etwa 60-mal pro Sekunde auf.
// Jedes Mal drehen wir den Würfel ein Stück weiter und malen das Bild neu.
renderer.setAnimationLoop(() => {
  wuerfel.rotation.x += 0.005; // Drehung um die X-Achse (im Bogenmaß)
  wuerfel.rotation.y += 0.01; // Drehung um die Y-Achse
  renderer.render(szene, kamera);
});

console.log('ninsida-viewer: Szene läuft');
