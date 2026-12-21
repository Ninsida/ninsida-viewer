// dreimf-laden.js – Eigener kleiner 3MF-Entpacker, der auch Bambu-Studio-Projekte versteht.
//
// So ist eine 3MF aufgebaut:
//   - Sie ist eine ZIP-Datei mit mehreren Dateien darin.
//   - "3D/3dmodel.model" (XML) listet die Objekte und wo sie auf dem Bett stehen (<build>).
//   - Ein Objekt hat entweder direkt eine Form (<mesh>) oder verweist auf Bauteile (<component>).
//   - Bambu Studio legt die Formen in eigene Dateien unter "3D/Objects/" (Production Extension).
//     Darum scheitert der eingebaute Three.js-Loader – wir folgen den Verweisen einfach selbst.
//   - Die Teilenamen stehen bei Bambu in "Metadata/model_settings.config".

import * as THREE from 'three';
import { unzipSync, strFromU8 } from 'three/examples/jsm/libs/fflate.module.js';
import { ausBambu } from './filament.js';

// Umrechnung in mm, falls eine 3MF eine andere Einheit benutzt
const EINHEIT_IN_MM = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };

/**
 * Liest eine 3MF-Datei. Ergebnis: { teile: [{ name, geometrie, filament }, ...], drucker: Name oder null }
 */
export async function lade3mf(datei) {
  // 1) ZIP entpacken: Ergebnis ist ein Objekt { "Pfad/in/der/zip": Bytes, ... }
  const zip = unzipSync(new Uint8Array(await datei.arrayBuffer()));

  // 2) Hauptdatei finden (normalerweise "3D/3dmodel.model")
  const hauptPfad =
    Object.keys(zip).find((pfad) => pfad.toLowerCase() === '3d/3dmodel.model') ||
    Object.keys(zip).find((pfad) => /^3D\/[^/]+\.model$/i.test(pfad));
  if (!hauptPfad) throw new Error('Keine 3D-Modelldatei in der 3MF gefunden');

  // Gelesene XML-Dateien merken, damit wir keine Datei doppelt lesen
  const xmlSpeicher = new Map();
  function leseXml(pfad) {
    const sauber = pfad.replace(/^\//, ''); // führenden "/" entfernen
    if (!xmlSpeicher.has(sauber)) {
      const bytes = zip[sauber];
      if (!bytes) throw new Error(`Datei fehlt in der 3MF: ${sauber}`);
      xmlSpeicher.set(sauber, new DOMParser().parseFromString(strFromU8(bytes), 'application/xml'));
    }
    return xmlSpeicher.get(sauber);
  }

  const haupt = leseXml(hauptPfad);
  const einheit = haupt.documentElement.getAttribute('unit') || 'millimeter';
  const skalierung = EINHEIT_IN_MM[einheit] ?? 1;
  const bambu = leseBambuInfos(zip);
  const projekt = leseProjekt(zip);

  // 3) Jeden Eintrag im <build> durchgehen: Das sind die Objekte, die auf dem Bett stehen
  const teile = [];
  const eintraege = haupt.getElementsByTagName('item');
  for (const eintrag of eintraege) {
    const objektId = eintrag.getAttribute('objectid');
    const matrix = new THREE.Matrix4().makeScale(skalierung, skalierung, skalierung);
    matrix.multiply(leseMatrix(eintrag.getAttribute('transform')));
    const objektName = bambu.objektNamen.get(objektId) || `Objekt ${objektId}`;
    sammleTeile(hauptPfad, objektId, matrix, objektName, bambu.objektRollen.get(objektId));
  }
  return { teile, drucker: projekt.printer_model || null };

  // Sucht ein Objekt und sammelt seine Formen ein – folgt dabei allen Verweisen (Komponenten).
  function sammleTeile(pfad, objektId, matrix, name, rolle) {
    const objekt = findeObjekt(leseXml(pfad), objektId);
    if (!objekt) throw new Error(`Objekt ${objektId} nicht gefunden in ${pfad}`);

    // Fall A: Das Objekt hat direkt eine Form
    const mesh = objekt.getElementsByTagName('mesh')[0];
    if (mesh) {
      const geometrie = baueGeometrie(mesh);
      geometrie.applyMatrix4(matrix); // an die richtige Stelle auf dem Bett setzen
      if (matrix.determinant() < 0) dreheDreieckeUm(geometrie); // negativ = Teil ist gespiegelt
      teile.push({ name, geometrie, filament: filamentVon(projekt, rolle) });
      return;
    }

    // Fall B: Das Objekt besteht aus Komponenten (Verweise, oft in andere Dateien)
    const komponenten = Array.from(objekt.getElementsByTagName('component'));
    komponenten.forEach((komponente, nummer) => {
      const teilId = komponente.getAttribute('objectid');
      // Modifier, negative Teile usw. werden nicht gedruckt → nicht anzeigen
      const art = bambu.teilArten.get(teilId);
      if (art && art !== 'normal_part') return;

      const teilPfad = komponente.getAttribute('p:path') || pfad; // ohne p:path: gleiche Datei
      const teilMatrix = matrix.clone().multiply(leseMatrix(komponente.getAttribute('transform')));
      // Besteht ein Objekt aus mehreren Teilen, bekommt jedes seinen eigenen Namen
      const teilName =
        komponenten.length > 1 ? bambu.teilNamen.get(teilId) || `${name} · Teil ${nummer + 1}` : name;
      // Ein Bauteil kann eine andere Filamentrolle haben als sein Objekt
      sammleTeile(teilPfad, teilId, teilMatrix, teilName, bambu.teilRollen.get(teilId) || rolle);
    });
  }
}

/**
 * Findet in einem XML-Dokument das <object> mit der passenden id.
 */
function findeObjekt(dokument, id) {
  for (const objekt of dokument.getElementsByTagName('object')) {
    if (objekt.getAttribute('id') === id) return objekt;
  }
  return null;
}

/**
 * Baut aus <vertices> und <triangles> eine Three.js-Geometrie.
 */
function baueGeometrie(mesh) {
  // Eckpunkte: je drei Zahlen x, y, z hintereinander
  const punkte = mesh.getElementsByTagName('vertex');
  const positionen = new Float32Array(punkte.length * 3);
  for (let i = 0; i < punkte.length; i++) {
    positionen[i * 3] = parseFloat(punkte[i].getAttribute('x'));
    positionen[i * 3 + 1] = parseFloat(punkte[i].getAttribute('y'));
    positionen[i * 3 + 2] = parseFloat(punkte[i].getAttribute('z'));
  }

  // Dreiecke: je drei Nummern, die auf Eckpunkte zeigen
  const dreiecke = mesh.getElementsByTagName('triangle');
  const indizes = new Uint32Array(dreiecke.length * 3);
  for (let i = 0; i < dreiecke.length; i++) {
    indizes[i * 3] = parseInt(dreiecke[i].getAttribute('v1'), 10);
    indizes[i * 3 + 1] = parseInt(dreiecke[i].getAttribute('v2'), 10);
    indizes[i * 3 + 2] = parseInt(dreiecke[i].getAttribute('v3'), 10);
  }

  const geometrie = new THREE.BufferGeometry();
  geometrie.setAttribute('position', new THREE.BufferAttribute(positionen, 3));
  geometrie.setIndex(new THREE.BufferAttribute(indizes, 1));

  // Jedes Dreieck bekommt eigene Eckpunkte, damit Kanten scharf aussehen (wie bei STL)
  const kantig = geometrie.toNonIndexed();
  kantig.computeVertexNormals(); // Normalen = Richtung, in die jede Fläche zeigt (fürs Licht)
  geometrie.dispose();
  return kantig;
}

/**
 * Beim Spiegeln wird jedes Dreieck "auf links" gedreht (außen und innen vertauscht).
 * Wir tauschen den 2. und 3. Eckpunkt jedes Dreiecks, dann stimmt die Außenseite wieder.
 */
function dreheDreieckeUm(geometrie) {
  for (const name of ['position', 'normal']) {
    const werte = geometrie.attributes[name].array;
    for (let i = 0; i < werte.length; i += 9) {
      for (let k = 0; k < 3; k++) {
        [werte[i + 3 + k], werte[i + 6 + k]] = [werte[i + 6 + k], werte[i + 3 + k]];
      }
    }
  }
}

/**
 * Wandelt den 3MF-Text "m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32" in eine Matrix um.
 * Die ersten 9 Zahlen drehen/skalieren, die letzten 3 verschieben (x, y, z in mm).
 */
function leseMatrix(text) {
  const matrix = new THREE.Matrix4(); // ohne Text: "nichts verändern"
  if (!text) return matrix;
  const m = text.trim().split(/\s+/).map(Number);
  // 3MF schreibt die Zahlen zeilenweise, Three.js erwartet sie spaltenweise → umsortieren
  matrix.set(m[0], m[3], m[6], m[9], m[1], m[4], m[7], m[10], m[2], m[5], m[8], m[11], 0, 0, 0, 1);
  return matrix;
}

/**
 * Liest die Projekt-Einstellungen: Drucker, Filamente und vieles mehr.
 * Diese Datei ist kein XML, sondern JSON (ein einfaches Textformat für Daten).
 */
function leseProjekt(zip) {
  const bytes = zip['Metadata/project_settings.config'];
  if (!bytes) return {};
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    return {}; // unlesbar: Das Modell selbst soll trotzdem laden
  }
}

/**
 * Filament einer Rolle ("extruder" bei Bambu, gezählt ab 1). Ohne Angabe: undefined.
 */
function filamentVon(projekt, rolle = 1) {
  const farbe = projekt.filament_colour?.[rolle - 1];
  if (!farbe) return undefined;
  return ausBambu({
    farbe,
    typ: projekt.filament_type?.[rolle - 1],
    profil: projekt.filament_settings_id?.[rolle - 1],
  });
}

/**
 * Liest Bambu-spezifische Zusatzinfos: Namen, Art und Filamentrolle der Objekte und Teile.
 * Fehlt die Datei (z. B. bei 3MFs aus anderen Programmen), bleiben die Listen einfach leer.
 */
function leseBambuInfos(zip) {
  const objektNamen = new Map();
  const teilNamen = new Map();
  const teilArten = new Map();
  const objektRollen = new Map(); // welche Filamentrolle
  const teilRollen = new Map();

  const bytes = zip['Metadata/model_settings.config'];
  if (!bytes) return { objektNamen, teilNamen, teilArten, objektRollen, teilRollen };

  const dokument = new DOMParser().parseFromString(strFromU8(bytes), 'application/xml');
  // Einen Wert aus den <metadata key="..." value="..."> direkt unter einem Element lesen
  const wertVon = (element, schluessel) => {
    for (const meta of element.children) {
      if (meta.tagName === 'metadata' && meta.getAttribute('key') === schluessel) return meta.getAttribute('value');
    }
    return null;
  };
  const nameAus = (element) => wertVon(element, 'name')?.replace(/\.(stl|3mf|obj|step)$/i, '') ?? null;
  const rolleAus = (element) => Number(wertVon(element, 'extruder')) || undefined;

  for (const objekt of dokument.querySelectorAll('config > object')) {
    objektNamen.set(objekt.getAttribute('id'), nameAus(objekt));
    objektRollen.set(objekt.getAttribute('id'), rolleAus(objekt));
    for (const teil of objekt.getElementsByTagName('part')) {
      teilNamen.set(teil.getAttribute('id'), nameAus(teil));
      teilRollen.set(teil.getAttribute('id'), rolleAus(teil));
      teilArten.set(teil.getAttribute('id'), teil.getAttribute('subtype') || 'normal_part');
    }
  }
  return { objektNamen, teilNamen, teilArten, objektRollen, teilRollen };
}
