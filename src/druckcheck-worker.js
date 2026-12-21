// druckcheck-worker.js – Rechnet die Druckprüfungen im Hintergrund ("Web Worker").
//
// Ein Worker hat keinen Zugriff auf die Seite. Er bekommt eine Nachricht mit Zahlen,
// rechnet und schickt Zahlen zurück. Gefärbt wird erst in druckcheck.js.
//
// Rückgabe pro Teil: { nummer, punkte, werte }
//   punkte  Eckpunkte der Dreiecke (große Dreiecke sind unterteilt, damit die Farbkarte fein genug ist)
//   werte   eine Zahl pro Eckpunkt: Winkel (Grad), Wandstärke (mm) oder Abstand (mm)

import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const HOECHSTENS = 500000; // Dreiecke pro Teil, sonst wird die Anzeige langsam
const GENAU_BIS = 20000; // Dreiecke beider Teile: Darüber dauert das exakte Nachrechnen zu lange
const NAH = 3; // mm: Weiter entfernte Stellen sind für die Passung uninteressant
const BERUEHRT = 0.02; // mm: Darunter gilt "liegt auf"

self.onmessage = ({ data }) => {
  const { art, teile } = data;
  try {
    if (art === 'ueberhang') self.postMessage({ teile: teile.map(pruefeUeberhang) });
    if (art === 'wand') {
      self.postMessage({
        teile: teile.map((teil, i) => {
          self.postMessage({ fortschritt: i / teile.length });
          return pruefeWand(teil, (anteil) => self.postMessage({ fortschritt: (i + anteil) / teile.length }));
        }),
      });
    }
    if (art === 'passung') self.postMessage(pruefePassung(teile[0], teile[1]));
  } catch (fehler) {
    self.postMessage({ fehler: String(fehler) });
  }
};

// ---------- Überhänge ----------
/** Winkel jedes Dreiecks: 0 = senkrechte Wand, 90 = waagerechte Decke, negativ = zeigt nach oben. */
function pruefeUeberhang({ nummer, punkte, oben }) {
  const hoch = new THREE.Vector3(...oben);
  const werte = new Float32Array(punkte.length / 3);

  // Unterste Stelle in Druckrichtung: Was hier aufliegt, wird vom Druckbett gehalten
  let unten = Infinity;
  const p = new THREE.Vector3();
  for (let i = 0; i < punkte.length; i += 3) unten = Math.min(unten, p.fromArray(punkte, i).dot(hoch));

  jedesDreieck(punkte, (a, b, c, normale, i) => {
    let winkel = -THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(normale.dot(hoch), -1, 1)));
    const hoechster = Math.max(a.dot(hoch), b.dot(hoch), c.dot(hoch));
    if (hoechster < unten + 0.05) winkel = -90; // liegt auf dem Bett
    werte.fill(winkel, i, i + 3);
  });
  return { nummer, punkte, werte };
}

// ---------- Wandstärke ----------
/**
 * Von jeder Stelle ein Strahl ins Material hinein, bis er auf der anderen Seite herauskommt.
 * Bei Wänden läuft er waagerecht (zur Druckrichtung), denn die Linienbreite der Düse zählt auch
 * waagerecht. Bei flachen Böden und Decken läuft er senkrecht zur Fläche.
 */
function pruefeWand({ nummer, punkte, oben }, melde) {
  const hoch = new THREE.Vector3(...oben);
  const baum = baueBaum(punkte);
  const fein = unterteile(punkte);
  const werte = new Float32Array(fein.length / 3);
  const strahl = new THREE.Ray();
  const mitte = new THREE.Vector3();

  jedesDreieck(fein, (a, b, c, normale, i) => {
    if (i % 60000 === 0) melde(i / werte.length);
    const richtung = normale.clone().negate();
    const steil = Math.abs(normale.dot(hoch));
    if (steil < 0.87) richtung.addScaledVector(hoch, -richtung.dot(hoch)).normalize(); // Wand

    mitte.copy(a).add(b).add(c).divideScalar(3);
    [a, b, c].forEach((ecke, k) => {
      // Etwas ins Dreieck hineinrücken: Genau auf einer Kante wäre nicht klar, welche Fläche gilt
      strahl.origin.copy(ecke).lerp(mitte, 0.2).addScaledVector(richtung, 0.0005);
      strahl.direction.copy(richtung);
      werte[i + k] = bisZurRueckseite(baum, strahl, normale);
    });
  });
  return { nummer, punkte: fein, werte };
}

function bisZurRueckseite(baum, strahl, normale) {
  let treffer = baum.raycastFirst(strahl, THREE.DoubleSide);
  if (treffer && treffer.face.normal.dot(strahl.direction) < 0) {
    // Traf zuerst eine Vorderseite (ineinander steckende Körper): nächste Rückseite suchen
    const alle = baum.raycast(strahl, THREE.DoubleSide).sort((x, y) => x.distance - y.distance);
    treffer = alle.find((t) => t.face.normal.dot(strahl.direction) > 0);
  }
  if (!treffer) return Infinity; // Loch im Modell
  // Eine Wand hat zwei ungefähr parallele Seiten. Laufen sie schräg aufeinander zu, ist es
  // eine Kante oder Gewindespitze, die ist immer dünn und kein Fehler.
  if (treffer.face.normal.dot(normale) > -0.6) return Infinity;
  return treffer.distance;
}

// ---------- Passung ----------
/** Abstand jeder Stelle eines Teils zum anderen Teil. Negativ = steckt im anderen Teil. */
function pruefePassung(a, b) {
  const baumA = baueBaum(a.punkte);
  const baumB = baueBaum(b.punkte);
  const teilA = messeAbstaende(a, baumB, (f) => self.postMessage({ fortschritt: f / 2 }));
  const teilB = messeAbstaende(b, baumA, (f) => self.postMessage({ fortschritt: 0.5 + f / 2 }));

  // Kleinster Abstand und wo er liegt
  let kleinster = Infinity;
  let ort = null;
  for (const { punkte, werte } of [teilA, teilB]) {
    werte.forEach((wert, i) => {
      if (wert < kleinster) {
        kleinster = wert;
        ort = [punkte[i * 3], punkte[i * 3 + 1], punkte[i * 3 + 2]];
      }
    });
  }
  // Zwischen den geprüften Punkten kann es noch enger sein (Kante an Kante): genau nachrechnen.
  // Feine Modelle haben ohnehin so viele Punkte, dass das kaum etwas ändert.
  const genauRechnen = (a.punkte.length + b.punkte.length) / 9 < GENAU_BIS;
  if (kleinster > BERUEHRT && genauRechnen) {
    const beiA = {};
    const grenze = kleinster === Infinity ? Infinity : kleinster + 1e-4;
    const genau = baumA.closestPointToGeometry(baumB.geometry, new THREE.Matrix4(), beiA, {}, 0, grenze);
    if (genau && genau.distance < kleinster) {
      kleinster = genau.distance;
      ort = genau.point.toArray();
    }
  }
  return { teile: [teilA, teilB], kleinster, ort };
}

function messeAbstaende({ nummer, punkte }, anderer, melde) {
  const fein = unterteile(punkte);
  const werte = new Float32Array(fein.length / 3).fill(Infinity);
  const kiste = anderer.getBoundingBox(new THREE.Box3()).expandByScalar(NAH);
  const punkt = new THREE.Vector3();
  const strahl = new THREE.Ray();
  // Schräge Richtung, damit der Strahl nicht genau entlang gerader Kanten läuft
  strahl.direction.set(0.3713, 0.8421, 0.3913).normalize();
  const ziel = {};

  for (let i = 0; i < werte.length; i++) {
    if (i % 60000 === 0) melde(i / werte.length);
    punkt.fromArray(fein, i * 3);
    if (!kiste.containsPoint(punkt)) continue;

    // Steckt der Punkt im anderen Teil? Dann trifft ein Strahl zuerst auf eine Innenseite
    strahl.origin.copy(punkt);
    const treffer = anderer.raycastFirst(strahl, THREE.DoubleSide);
    const innen = Boolean(treffer) && treffer.face.normal.dot(strahl.direction) > 0;

    const naechster = anderer.closestPointToPoint(punkt, ziel, 0, innen ? Infinity : NAH);
    if (!naechster) continue;
    werte[i] = innen && naechster.distance > BERUEHRT ? -naechster.distance : naechster.distance;
  }
  return { nummer, punkte: fein, werte };
}

// ---------- Hilfen ----------
function baueBaum(punkte) {
  const geometrie = new THREE.BufferGeometry();
  geometrie.setAttribute('position', new THREE.BufferAttribute(punkte.slice(), 3));
  return new MeshBVH(geometrie);
}

/** Ruft fn(a, b, c, normale, i) für jedes Dreieck auf, i = Nummer des ersten Eckpunkts. */
function jedesDreieck(punkte, fn) {
  const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const kante = new THREE.Vector3();
  for (let i = 0; i < punkte.length / 3; i += 3) {
    a.fromArray(punkte, i * 3);
    b.fromArray(punkte, i * 3 + 3);
    c.fromArray(punkte, i * 3 + 6);
    n.copy(b).sub(a).cross(kante.copy(c).sub(a)).normalize();
    fn(a, b, c, n, i);
  }
}

/** Teilt große Dreiecke an ihrer längsten Seite, bis keine Seite mehr zu lang ist. */
function unterteile(punkte) {
  const kiste = new THREE.Box3().setFromArray(punkte);
  let laengste = Math.max(kiste.getSize(new THREE.Vector3()).length() / 140, 0.6); // mm
  for (;;) {
    const ergebnis = versucheUnterteilen(punkte, laengste);
    if (ergebnis) return new Float32Array(ergebnis);
    laengste *= 1.5; // zu viele Dreiecke: gröber
    if (laengste > 1000) return punkte;
  }
}

function versucheUnterteilen(punkte, laengste) {
  const fertig = [];
  const offen = [];
  const grenze = laengste ** 2;
  const laenge2 = (d, i, j) => (d[i] - d[j]) ** 2 + (d[i + 1] - d[j + 1]) ** 2 + (d[i + 2] - d[j + 2]) ** 2;

  for (let start = 0; start < punkte.length; start += 9) {
    offen.push(Array.from(punkte.subarray(start, start + 9)));
    while (offen.length > 0) {
      const d = offen.pop();
      const seiten = [laenge2(d, 0, 3), laenge2(d, 3, 6), laenge2(d, 6, 0)];
      const groesste = Math.max(...seiten);
      if (groesste <= grenze) {
        fertig.push(...d);
        if (fertig.length > HOECHSTENS * 9 && fertig.length > punkte.length * 1.5) return null;
        continue;
      }
      // Dreieck so drehen, dass die längste Seite von p nach q geht, dann in der Mitte teilen
      const k = seiten.indexOf(groesste) * 3;
      const p = d.slice(k, k + 3);
      const q = d.slice((k + 3) % 9, ((k + 3) % 9) + 3);
      const r = d.slice((k + 6) % 9, ((k + 6) % 9) + 3);
      const m = p.map((wert, i) => (wert + q[i]) / 2);
      offen.push([...p, ...m, ...r], [...m, ...q, ...r]);
    }
  }
  return fertig;
}
