// main.js – Startpunkt der App.
// Vite lädt diese Datei, sobald die Seite (index.html) geöffnet wird.
// Hier stecken wir die einzelnen Module zusammen.

import { erstelleSzene } from './szene.js';
import { erstelleWuerfel } from './wuerfel.js';
import { erstelleSteuerung, kameraAufObjekt } from './steuerung.js';
import { erstelleDruckbett } from './druckbett.js';

// Das HTML-Element, in das die 3D-Szene gezeichnet wird
const container = document.querySelector('#viewer');

// Viewer-Kern aufbauen
const { szene, kamera, renderer } = erstelleSzene(container);

// Maus- und Touch-Steuerung für die Kamera
const steuerung = erstelleSteuerung(kamera, renderer.domElement);

// Druckbett unter das Modell legen und per Auswahlliste umschaltbar machen
const bettAuswahl = document.querySelector('#bett-auswahl');
const druckbett = erstelleDruckbett(szene, bettAuswahl.value);
bettAuswahl.addEventListener('change', () => druckbett.wechsle(bettAuswahl.value));

// Testwürfel (30 mm) auf das Bett stellen: Mitte 15 mm hoch, damit die Unterseite auf 0 liegt
const wuerfel = erstelleWuerfel(30);
wuerfel.position.y = 15;
szene.add(wuerfel);
kameraAufObjekt(kamera, steuerung, wuerfel);

// ANIMATIONSSCHLEIFE: Der Browser ruft diese Funktion etwa 60-mal pro Sekunde auf.
renderer.setAnimationLoop(() => {
  steuerung.update(); // nötig für das sanfte Auslaufen (Damping)
  renderer.render(szene, kamera);
});

console.log('ninsida-viewer: Szene läuft');
