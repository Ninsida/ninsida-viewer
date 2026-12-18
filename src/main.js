// main.js – Startpunkt der App.
// Vite lädt diese Datei, sobald die Seite (index.html) geöffnet wird.
// Hier stecken wir die einzelnen Module zusammen.

import { erstelleSzene } from './szene.js';
import { erstelleWuerfel } from './wuerfel.js';
import { erstelleSteuerung, kameraAufObjekt } from './steuerung.js';
import { erstelleDruckbett } from './druckbett.js';
import { erstelleDateiEingang } from './datei-eingang.js';
import { ladeStl } from './stl-laden.js';

// Das HTML-Element, in das die 3D-Szene gezeichnet wird
const container = document.querySelector('#viewer');
const status = document.querySelector('#status');

// Viewer-Kern aufbauen
const { szene, kamera, renderer } = erstelleSzene(container);

// Maus- und Touch-Steuerung für die Kamera
const steuerung = erstelleSteuerung(kamera, renderer.domElement);

// Druckbett unter das Modell legen und per Auswahlliste umschaltbar machen
const bettAuswahl = document.querySelector('#bett-auswahl');
const druckbett = erstelleDruckbett(szene, bettAuswahl.value);
bettAuswahl.addEventListener('change', () => druckbett.wechsle(bettAuswahl.value));

// Das aktuell angezeigte Modell. Zu Beginn der Testwürfel (30 mm), Unterseite auf dem Bett.
let aktuellesModell = erstelleWuerfel(30);
aktuellesModell.position.y = 15;
szene.add(aktuellesModell);
kameraAufObjekt(kamera, steuerung, aktuellesModell);

// Wenn eine Datei kommt (per Ziehen oder Knopf): prüfen, laden, altes Modell ersetzen
erstelleDateiEingang(document.querySelector('#stl-knopf'), async (datei, anzahl) => {
  const endung = datei.name.split('.').pop().toLowerCase();

  if (endung === '3mf') {
    zeigeStatus('3MF kommt in Phase 2. Bis dahin in Bambu Studio als STL exportieren.', true);
    return;
  }
  if (endung !== 'stl') {
    zeigeStatus(`„${datei.name}“ ist keine STL-Datei.`, true);
    return;
  }

  zeigeStatus(`Lade ${datei.name} …`);
  try {
    const neuesModell = await ladeStl(datei);
    entferneModell(aktuellesModell);
    aktuellesModell = neuesModell;
    szene.add(aktuellesModell);
    kameraAufObjekt(kamera, steuerung, aktuellesModell);

    const hinweis = anzahl > 1 ? ' (nur die erste Datei – Baugruppen kommen in Phase 2)' : '';
    zeigeStatus(datei.name + hinweis);
  } catch (fehler) {
    console.error(fehler);
    zeigeStatus(`„${datei.name}“ konnte nicht gelesen werden.`, true);
  }
});

// Altes Modell aus der Szene nehmen und seinen Speicher freigeben
function entferneModell(modell) {
  szene.remove(modell);
  modell.geometry.dispose();
  modell.material.dispose();
}

// Text in der Statuszeile anzeigen (rot, wenn es ein Fehler ist)
function zeigeStatus(text, istFehler = false) {
  status.textContent = text;
  status.classList.toggle('fehler', istFehler);
}

// ANIMATIONSSCHLEIFE: Der Browser ruft diese Funktion etwa 60-mal pro Sekunde auf.
renderer.setAnimationLoop(() => {
  steuerung.update(); // nötig für das sanfte Auslaufen (Damping)
  renderer.render(szene, kamera);
});

console.log('ninsida-viewer: Szene läuft');
