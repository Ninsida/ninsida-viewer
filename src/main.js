// main.js – Startpunkt der App.
// Vite lädt diese Datei, sobald die Seite (index.html) geöffnet wird.
// Hier stecken wir die einzelnen Module zusammen.

import { erstelleSzene } from './szene.js';
import { erstelleWuerfel } from './wuerfel.js';
import { erstelleSteuerung, kameraAufObjekt } from './steuerung.js';
import { erstelleDruckbett } from './druckbett.js';
import { erstelleBettWahl } from './bett-wahl.js';
import { erstelleDateiEingang } from './datei-eingang.js';
import { ladeStl } from './stl-laden.js';
import { lade3mf } from './dreimf-laden.js';
import { stelleAufrecht, erstelleBaugruppe, entferneBaugruppe } from './baugruppe.js';
import { zeigeTeileliste, faerbePunkte } from './teileliste.js';
import { erstelleSchnitt } from './schnitt.js';
import { erstelleMessen } from './messen.js';
import { erstelleExplosion } from './explosion.js';
import { erstelleDruck } from './druck.js';
import { erstelleDruckcheck } from './druckcheck.js';
import { erstelleLampe } from './lampe.js';
import { erstelleBibliothek } from './bibliothek.js';
import { bereiteSpiegelungVor } from './druck-material.js';
import { zerlegeModell } from './zerlegen.js';
import { aussenmasse } from './masse.js';

const LUFT_IM_RAUM = 1.9; // Beim Lampenlicht weiter weg, damit man Wände und Schatten sieht

// Das HTML-Element, in das die 3D-Szene gezeichnet wird
const container = document.querySelector('#viewer');
const status = document.querySelector('#status');
const teileliste = document.querySelector('#teileliste');

// Viewer-Kern aufbauen
const { szene, kamera, renderer, tageslicht } = erstelleSzene(container);
bereiteSpiegelungVor(renderer);

// Maus- und Touch-Steuerung für die Kamera
const steuerung = erstelleSteuerung(kamera, renderer.domElement);

// Druckbett unter das Modell legen; die Wahl kommt von Hand, aus der 3MF oder aus dem Speicher
const druckbett = erstelleDruckbett(szene);
const bettWahl = erstelleBettWahl(document.querySelector('#bett-auswahl'), druckbett);

// Werkzeuge: Schnitt, Messen, Explosion, Druck, Licht und Check
const schnitt = erstelleSchnitt({
  szene,
  kamera,
  renderer,
  steuerung,
  panel: document.querySelector('#schnitt-panel'),
});
const messen = erstelleMessen({
  szene,
  kamera,
  renderer,
  schnitt,
  panel: document.querySelector('#messen-panel'),
  beschriftungen: document.querySelector('#beschriftungen'),
  // Wer gerade an einem Griff zieht, will nicht messen
  griffBelegt: () => schnitt.griffBelegt() || lampe.griffBelegt(),
});
const explosion = erstelleExplosion({
  panel: document.querySelector('#explosion-panel'),
  beiBewegung(stand) {
    schnitt.passeBereichAn();
    messen.setzeStand(stand);
    lampe.teileGeaendert();
  },
});
document.querySelector('#explosion-einpassen').addEventListener('click', () => {
  kameraAufObjekt(kamera, steuerung, aktuellesModell, true);
});
const druck = erstelleDruck({
  panel: document.querySelector('#druck-panel'),
  tauscheGeometrie(nummer, geometrie) {
    const teil = aktuellesModell.children[nummer];
    teil.geometry.disposeBoundsTree?.();
    teil.geometry.dispose();
    teil.geometry = geometrie;
    messen.formGeaendert(teil);
    aktuellesModell.updateMatrixWorld(true);
    lampe.formGeaendert();
    check.formGeaendert();
  },
  beiMaterial() {
    faerbePunkte(teileliste, aktuellesModell);
    lampe.materialGeaendert(); // passt auch die Schnittflächen an (beiRaumlicht)
  },
});
const lampe = erstelleLampe({
  szene,
  kamera,
  renderer,
  steuerung,
  tageslicht,
  panel: document.querySelector('#licht-panel'),
  beiSchalten(an) {
    if (an && check.istAktiv()) schalteCheck(false); // Farbkarte und Lampenlicht vertragen sich nicht
    druckbett.setzeSichtbar(!an); // im Raum steht die Lampe auf dem Boden, nicht auf dem Druckbett
    druck.erzwingeGedruckt(an);
    // Im Raum etwas zurücktreten, damit man die Wände sieht, und nicht unter den Boden schauen
    steuerung.maxPolarAngle = Math.PI * (an ? 0.5 : 0.95);
    kameraAufObjekt(kamera, steuerung, aktuellesModell, true, an ? LUFT_IM_RAUM : 1.2);
  },
  beiRaumlicht: (helligkeit) => schnitt.farbenGeaendert(helligkeit),
});
const check = erstelleDruckcheck({
  szene,
  panel: document.querySelector('#check-panel'),
  beiSchalten(an) {
    if (an && lampe.istAktiv()) schalteLicht(false);
  },
});
const schalteSchnitt = verbindeKnopf('#schnitt-knopf', schnitt);
verbindeKnopf('#messen-knopf', messen);
const schalteExplosion = verbindeKnopf('#explosion-knopf', explosion);
verbindeKnopf('#druck-knopf', druck);
const schalteLicht = verbindeKnopf('#licht-knopf', lampe);
const schalteCheck = verbindeKnopf('#check-knopf', check);

// Zerlegen: Teile an der Schnittebene trennen. Der Stand davor wird für "rückgängig" gemerkt.
const originalKnopf = document.querySelector('#original-knopf');
const fruehereTeile = []; // ein Eintrag pro Zerlegen, der letzte ist der neueste
document.querySelector('#zerlegen-knopf').addEventListener('click', zerlege);
originalKnopf.addEventListener('click', () => {
  zeigeModell(fruehereTeile.pop(), true);
  zeigeStatus(fruehereTeile.length > 0 ? 'Letztes Zerlegen rückgängig gemacht' : 'Wieder das Original');
});

// Online-Bibliothek
const bibliothek = erstelleBibliothek({
  knopf: document.querySelector('#bibliothek-knopf'),
  fenster: document.querySelector('#bibliothek'),
  holeStand,
  async oeffne(dateien, modell) {
    if (!(await ladeDateien(dateien))) throw new Error('Die Dateien konnten nicht gelesen werden.');
    stelleHer(modell);
  },
});

// Zu Beginn den Testwürfel (30 mm) zeigen
let aktuellesModell = null;
let aktuelleDateien = []; // die geladenen Dateien, zum Hochladen in die Bibliothek
let aktuelleTeile = []; // die Liste, aus der das Modell gebaut ist
let modellName = 'testwuerfel'; // Namen der geladenen Teile, zum Merken der Lampenposition
zeigeModell(stelleAufrecht([erstelleWuerfel(30)]));

// Wenn Dateien kommen (per Ziehen oder Knopf): laden, es ist ein neues Modell
erstelleDateiEingang(document.querySelector('#datei-knopf'), async (dateien) => {
  if (await ladeDateien(dateien)) bibliothek.neuesModell();
});

// Alle Dateien lesen und zu einer Baugruppe zusammenfügen. Gibt true zurück, wenn es geklappt hat.
async function ladeDateien(dateien) {
  zeigeStatus(`Lade ${dateien.length === 1 ? dateien[0].name : dateien.length + ' Dateien'} …`);
  // Kurz warten, damit der Browser den Statustext anzeigt, bevor die Rechenarbeit losgeht
  await new Promise((fertig) => requestAnimationFrame(fertig));

  const alleTeile = [];
  const probleme = [];
  const gelesen = []; // Dateien, die geklappt haben
  let drucker = null; // steht nur in Bambu-3MFs

  // Jede Datei nacheinander lesen
  for (const datei of dateien) {
    const endung = datei.name.split('.').pop().toLowerCase();
    try {
      if (endung === 'stl') {
        alleTeile.push(...(await ladeStl(datei))); // ... = alle Teile einzeln anhängen
      } else if (endung === '3mf') {
        const ergebnis = await lade3mf(datei);
        alleTeile.push(...ergebnis.teile);
        drucker = drucker || ergebnis.drucker; // bei mehreren 3MFs zählt die erste
      } else {
        probleme.push(`„${datei.name}“ wird nicht unterstützt`);
        continue;
      }
      gelesen.push(datei);
    } catch (fehler) {
      console.error(fehler);
      probleme.push(`„${datei.name}“ konnte nicht gelesen werden`);
    }
  }

  if (alleTeile.length === 0) {
    zeigeStatus(probleme.join(' · ') || 'Keine Teile gefunden', true);
    return false;
  }

  aktuelleDateien = gelesen;
  modellName = alleTeile.map((teil) => teil.name).sort().join('+').slice(0, 200);
  fruehereTeile.length = 0; // neues Modell: Es gibt nichts mehr rückgängig zu machen
  zeigeModell(stelleAufrecht(alleTeile));

  const text = alleTeile.length === 1 ? alleTeile[0].name : `${alleTeile.length} Teile`;
  const bettHinweis = bettWahl.passeAn(drucker);
  zeigeStatus([text, bettHinweis, ...probleme].filter(Boolean).join(' · '), probleme.length > 0);
  schnitt.uebernimm([]); // gemerkte Schnitte gehören zum vorigen Modell
  return true;
}

// Alles einsammeln, was die Bibliothek speichert. Nach dem Zerlegen zählt das Original,
// denn die Stücke stehen in keiner Datei.
function holeStand(mitBild = true) {
  const teile = fruehereTeile[0] ?? aktuelleTeile;
  const zerlegt = fruehereTeile.length > 0;
  return {
    dateien: aktuelleDateien,
    name: aktuelleDateien.length === 1 ? aktuelleDateien[0].name.replace(/\.(stl|3mf)$/i, '') : `Baugruppe aus ${teile.length} Teilen`,
    vorschaubild: mitBild ? machVorschaubild() : null,
    einstellungen: {
      teile: {
        ...druck.exportiere(),
        explosion: zerlegt ? {} : explosion.exportiere(),
        liste: teile.map(({ name, filament, vase, sichtbar }, i) => ({
          name,
          filament,
          vase,
          sichtbar: zerlegt ? (sichtbar ?? true) : aktuellesModell.children[i].visible,
        })),
      },
      lichtquellen: lampe.exportiere(),
      schnitte: schnitt.exportiere(),
    },
  };
}

// Gespeicherte Einstellungen nach dem Laden der Dateien wieder einsetzen
function stelleHer({ teile = {}, lichtquellen, schnitte }) {
  const liste = teile.liste ?? [];
  aktuellesModell.children.forEach((mesh, i) => (mesh.visible = liste[i]?.sichtbar ?? true));
  zeigeListeDerTeile();
  druck.uebernimm(teile);
  explosion.uebernimm(teile.explosion);
  lampe.uebernimm(lichtquellen);
  schnitt.uebernimm(schnitte);
  zeigeMasse();
}

// Kleines Bild von der aktuellen Ansicht. Direkt nach dem Zeichnen, sonst wäre es leer.
function machVorschaubild() {
  renderer.render(szene, kamera);
  const quelle = renderer.domElement;
  const bild = document.createElement('canvas');
  bild.width = 320;
  bild.height = 240;
  // Mitte im Format 4:3 ausschneiden
  const breite = Math.min(quelle.width, (quelle.height * 4) / 3);
  const hoehe = (breite * 3) / 4;
  bild
    .getContext('2d')
    .drawImage(quelle, (quelle.width - breite) / 2, (quelle.height - hoehe) / 2, breite, hoehe, 0, 0, 320, 240);
  return bild.toDataURL('image/jpeg', 0.75);
}

// Altes Modell weg, neues rein und allen Werkzeugen Bescheid geben.
// Mit ansichtBehalten = true bleibt die Kamera, wo sie ist (z. B. nach dem Zerlegen).
function zeigeModell(teile, ansichtBehalten = false) {
  if (aktuellesModell) entferneBaugruppe(szene, aktuellesModell);
  aktuelleTeile = teile;
  aktuellesModell = erstelleBaugruppe(teile);
  szene.add(aktuellesModell);
  if (!ansichtBehalten) {
    kameraAufObjekt(kamera, steuerung, aktuellesModell, false, lampe.istAktiv() ? LUFT_IM_RAUM : 1.2);
  }
  originalKnopf.hidden = fruehereTeile.length === 0;

  schnitt.setzeModell(aktuellesModell);
  messen.setzeModell(aktuellesModell);
  explosion.setzeModell(aktuellesModell);
  zeigeListeDerTeile();
  druck.setzeModell(aktuellesModell, teile);
  lampe.setzeModell(aktuellesModell, modellName);
  check.setzeModell(aktuellesModell);
  zeigeMasse();
}

function zeigeListeDerTeile() {
  zeigeTeileliste(teileliste, aktuellesModell, () => {
    zeigeMasse();
    schnitt.passeBereichAn();
    lampe.teileGeaendert();
  });
}

// Alle sichtbaren Teile an der Schnittebene trennen und danach auseinanderfahren
async function zerlege() {
  zeigeStatus('Zerlege …');
  // Zwei Bilder warten, damit der Text erscheint, bevor die Rechenarbeit den Browser beschäftigt
  await new Promise((fertig) => requestAnimationFrame(() => requestAnimationFrame(fertig)));

  const { teile, zerlegt, probleme } = zerlegeModell(aktuellesModell, schnitt.ebene());
  if (zerlegt === 0) {
    zeigeStatus(probleme.join(' · ') || 'Die Schnittebene geht durch kein sichtbares Teil.', true);
    return;
  }
  // Einblenden und Ausblenden von eben auch fürs Rückgängigmachen merken
  aktuelleTeile.forEach((teil, i) => (teil.sichtbar = aktuellesModell.children[i].visible));
  fruehereTeile.push(aktuelleTeile);
  zeigeModell(teile, true);
  zeigeStatus([`Zerlegt in ${teile.length} Teile`, ...probleme].join(' · '), probleme.length > 0);

  schalteSchnitt(false);
  schalteExplosion(true);
  explosion.fahreNach(0.5);
}

// Außenmaße der sichtbaren Teile oben in der Leiste anzeigen
function zeigeMasse() {
  document.querySelector('#masse').textContent = aussenmasse(aktuellesModell);
}

// Knopf in der Leiste schaltet ein Werkzeug an und aus.
// Gibt eine Funktion zurück, mit der auch der Code das Werkzeug schalten kann.
function verbindeKnopf(auswahl, werkzeug) {
  const knopf = document.querySelector(auswahl);
  function schalte(an) {
    knopf.setAttribute('aria-pressed', String(an));
    werkzeug.setzeAktiv(an);
    // Auf schmalen Bildschirmen scrollen die Panels: das gerade geöffnete zeigen
    if (an) document.querySelector(auswahl.replace('-knopf', '-panel')).scrollIntoView({ block: 'nearest' });
    // Merker für style.css: Auf dem Handy rutscht dann die Teileliste nach oben
    const offen = document.querySelector('#werkzeugleiste [aria-pressed="true"]') !== null;
    document.body.classList.toggle('werkzeug-offen', offen);
  }
  knopf.addEventListener('click', () => schalte(knopf.getAttribute('aria-pressed') !== 'true'));
  return schalte;
}

// Text in der Statuszeile anzeigen (rot, wenn es ein Fehler ist)
function zeigeStatus(text, istFehler = false) {
  status.textContent = text;
  status.classList.toggle('fehler', istFehler);
}

// ANIMATIONSSCHLEIFE: Der Browser ruft diese Funktion etwa 60-mal pro Sekunde auf.
renderer.setAnimationLoop(() => {
  steuerung.update(); // nötig für das sanfte Auslaufen (Damping)
  explosion.aktualisiere();
  schnitt.aktualisiere();
  messen.aktualisiere();
  lampe.aktualisiere();
  check.aktualisiere();
  renderer.render(szene, kamera);
});

console.log('ninsida-viewer: Szene läuft');
