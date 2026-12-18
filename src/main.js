// main.js – Startpunkt der App.
// Vite lädt diese Datei, sobald die Seite (index.html) geöffnet wird.
// Hier stecken wir die einzelnen Module zusammen.

import { erstelleSzene } from './szene.js';
import { erstelleWuerfel } from './wuerfel.js';
import { erstelleSteuerung, kameraAufObjekt } from './steuerung.js';
import { erstelleDruckbett } from './druckbett.js';
import { erstelleDateiEingang } from './datei-eingang.js';
import { ladeStl } from './stl-laden.js';
import { lade3mf } from './dreimf-laden.js';
import { erstelleBaugruppe, entferneBaugruppe } from './baugruppe.js';
import { zeigeTeileliste } from './teileliste.js';

// Das HTML-Element, in das die 3D-Szene gezeichnet wird
const container = document.querySelector('#viewer');
const status = document.querySelector('#status');
const teileliste = document.querySelector('#teileliste');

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

// Wenn Dateien kommen (per Ziehen oder Knopf): alle lesen und zu einer Baugruppe zusammenfügen
erstelleDateiEingang(document.querySelector('#datei-knopf'), async (dateien) => {
  zeigeStatus(`Lade ${dateien.length === 1 ? dateien[0].name : dateien.length + ' Dateien'} …`);
  // Kurz warten, damit der Browser den Statustext anzeigt, bevor die Rechenarbeit losgeht
  await new Promise((fertig) => requestAnimationFrame(fertig));

  const alleTeile = [];
  const probleme = [];

  // Jede Datei nacheinander lesen
  for (const datei of dateien) {
    const endung = datei.name.split('.').pop().toLowerCase();
    try {
      if (endung === 'stl') {
        alleTeile.push(...(await ladeStl(datei))); // ... = alle Teile einzeln anhängen
      } else if (endung === '3mf') {
        alleTeile.push(...(await lade3mf(datei)));
      } else {
        probleme.push(`„${datei.name}“ wird nicht unterstützt`);
      }
    } catch (fehler) {
      console.error(fehler);
      probleme.push(`„${datei.name}“ konnte nicht gelesen werden`);
    }
  }

  if (alleTeile.length === 0) {
    zeigeStatus(probleme.join(' · ') || 'Keine Teile gefunden', true);
    return;
  }

  // Altes Modell weg, neue Baugruppe rein, Kamera einpassen
  entferneBaugruppe(szene, aktuellesModell);
  aktuellesModell = erstelleBaugruppe(alleTeile);
  szene.add(aktuellesModell);
  kameraAufObjekt(kamera, steuerung, aktuellesModell);
  zeigeTeileliste(teileliste, aktuellesModell);

  const text = alleTeile.length === 1 ? alleTeile[0].name : `${alleTeile.length} Teile`;
  zeigeStatus([text, ...probleme].join(' · '), probleme.length > 0);
});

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
