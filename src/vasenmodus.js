// vasenmodus.js – Zeigt ein massives Teil so, wie es im Vasenmodus gedruckt wird: als dünne Hülle.
//
// Im Vasenmodus fährt die Düse in einer Spirale nach oben und druckt nur den äußeren Umriss.
// Ergebnis: eine einzelne Wand, unten ein Boden, oben offen.
//
// So entsteht die Hülle:
//   1. Die Außenfläche bleibt, nur die flache Oberseite fällt weg.
//   2. Jeder Punkt der Außenfläche bekommt eine Kopie, die um die Wandstärke nach innen rückt.
//   3. Ein schmaler Rand verbindet oben außen und innen.

import * as THREE from 'three';

const FLACH = 0.01; // mm: So genau muss eine Fläche ganz oben oder ganz unten liegen
const DUENNSTE_WAND = 0.2; // mm: fast waagerechte Stellen, sonst wäre die Wand dort 0 dick

/**
 * Macht aus einer massiven Geometrie eine Hülle.
 * kopfueber = true: Das Teil wurde auf dem Kopf gedruckt, also liegt die Öffnung unten.
 * Ergebnis: { geometrie } oder { grund: 'warum es nicht geht' }
 */
export function macheVase(geometrie, wand, boden, kopfueber = false) {
  if (kopfueber) {
    // In Drucklage drehen, Hülle bauen, zurückdrehen
    const ergebnis = macheVase(geometrie.clone().rotateX(Math.PI), wand, boden);
    ergebnis.geometrie?.rotateX(Math.PI);
    return ergebnis;
  }

  const netz = verschweisse(geometrie);
  const { punkte, dreiecke } = netz;
  const { min, max } = netz;

  const umrisse = zaehleUmrisse(netz);
  if (umrisse !== 1) {
    return {
      grund:
        'Vasenmodus geht hier nicht: Auf manchen Höhen gibt es mehrere Umrisse ' +
        '(zum Beispiel ein Loch oder getrennte Stücke). Er braucht ein massives Teil mit genau einem.',
    };
  }

  // Jedes Dreieck einordnen: Oberseite, Boden oder Wand
  const anzahl = dreiecke.length / 3;
  const istOben = new Uint8Array(anzahl);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const normale = new THREE.Vector3();

  // Für jeden Punkt wird gesammelt, um wie viel die angrenzenden Flächen nach innen rücken.
  // Der neue Punkt muss auf allen verschobenen Flächen zugleich liegen. Das ist ein kleines
  // Gleichungssystem (3 Gleichungen für x, y, z). "links" sind 6 Zahlen einer symmetrischen Matrix.
  const links = new Float64Array((punkte.length / 3) * 6);
  const rechts = new Float64Array(punkte.length);

  for (let i = 0; i < anzahl; i++) {
    const ecken = [dreiecke[i * 3], dreiecke[i * 3 + 1], dreiecke[i * 3 + 2]];
    a.fromArray(punkte, ecken[0] * 3);
    b.fromArray(punkte, ecken[1] * 3);
    c.fromArray(punkte, ecken[2] * 3);
    normale.copy(b).sub(a).cross(c.clone().sub(a)).normalize();

    const allesOben = Math.min(a.y, b.y, c.y) > max - FLACH;
    const allesUnten = Math.max(a.y, b.y, c.y) < min + FLACH;
    let abstand;
    if (allesOben && normale.y > 0.9) {
      istOben[i] = 1;
      abstand = 0; // Der Rand oben bleibt auf seiner Höhe
    } else if (allesUnten && normale.y < -0.9) {
      abstand = boden;
    } else {
      // Die Wandstärke zählt waagerecht (Linienbreite). Bei schrägen Wänden ist sie,
      // senkrecht zur Fläche gemessen, entsprechend dünner.
      abstand = Math.max(wand * Math.hypot(normale.x, normale.z), Math.min(DUENNSTE_WAND, wand));
    }

    // Jede Ecke nach ihrem Winkel gewichten, damit die Einteilung in Dreiecke keine Rolle spielt
    const lagen = [a, b, c];
    for (let k = 0; k < 3; k++) {
      const zuNaechster = lagen[(k + 1) % 3].clone().sub(lagen[k]);
      const zuVoriger = lagen[(k + 2) % 3].clone().sub(lagen[k]);
      const gewicht = zuNaechster.angleTo(zuVoriger);
      const l = ecken[k] * 6;
      const r = ecken[k] * 3;
      const { x, y, z } = normale;
      links[l] += gewicht * x * x;
      links[l + 1] += gewicht * x * y;
      links[l + 2] += gewicht * x * z;
      links[l + 3] += gewicht * y * y;
      links[l + 4] += gewicht * y * z;
      links[l + 5] += gewicht * z * z;
      rechts[r] -= gewicht * abstand * x;
      rechts[r + 1] -= gewicht * abstand * y;
      rechts[r + 2] -= gewicht * abstand * z;
    }
  }

  const innen = verschiebeNachInnen(punkte, links, rechts, 3 * Math.max(wand, boden));
  for (let i = 1; i < innen.length; i += 3) {
    innen[i] = Math.min(Math.max(innen[i], min + boden), max); // nie durch den Boden oder über den Rand
  }

  // Alles zusammensetzen
  const ecken = [];
  const nimm = (quelle, nummer) => ecken.push(quelle[nummer * 3], quelle[nummer * 3 + 1], quelle[nummer * 3 + 2]);
  const kantenOben = new Set(); // alle Kanten der weggelassenen Oberseite
  for (let i = 0; i < anzahl; i++) {
    if (!istOben[i]) continue;
    for (let k = 0; k < 3; k++) kantenOben.add(`${dreiecke[i * 3 + k]}_${dreiecke[i * 3 + ((k + 1) % 3)]}`);
  }
  for (let i = 0; i < anzahl; i++) {
    if (istOben[i]) continue;
    const [p, q, r] = [dreiecke[i * 3], dreiecke[i * 3 + 1], dreiecke[i * 3 + 2]];
    nimm(punkte, p), nimm(punkte, q), nimm(punkte, r); // Außenfläche
    nimm(innen, p), nimm(innen, r), nimm(innen, q); // Innenfläche, andersherum, damit sie nach innen zeigt
    for (const [von, nach] of [[p, q], [q, r], [r, p]]) {
      if (!kantenOben.has(`${nach}_${von}`)) continue; // grenzt nicht an die Oberseite
      nimm(punkte, nach), nimm(punkte, von), nimm(innen, von); // Rand oben: zwei Dreiecke
      nimm(punkte, nach), nimm(innen, von), nimm(innen, nach);
    }
  }

  const huelle = new THREE.BufferGeometry();
  huelle.setAttribute('position', new THREE.Float32BufferAttribute(ecken, 3));
  huelle.computeVertexNormals();
  huelle.computeBoundingBox();
  return { geometrie: huelle };
}

/** STL-Dreiecke kennen ihre Nachbarn nicht. Hier bekommen gleiche Punkte dieselbe Nummer. */
function verschweisse(geometrie) {
  const { position } = geometrie.attributes;
  const { index } = geometrie;
  const nummern = new Map();
  const punkte = [];
  const dreiecke = [];
  let min = Infinity;
  let max = -Infinity;

  const anzahl = index ? index.count : position.count;
  for (let i = 0; i < anzahl; i += 3) {
    const ecken = [0, 1, 2].map((k) => {
      const v = index ? index.getX(i + k) : i + k;
      const [x, y, z] = [position.getX(v), position.getY(v), position.getZ(v)];
      const name = `${Math.round(x * 1e4)}_${Math.round(y * 1e4)}_${Math.round(z * 1e4)}`;
      let nummer = nummern.get(name);
      if (nummer === undefined) {
        nummer = punkte.length / 3;
        nummern.set(name, nummer);
        punkte.push(x, y, z);
        min = Math.min(min, y);
        max = Math.max(max, y);
      }
      return nummer;
    });
    // Dreiecke ohne Fläche weglassen
    if (ecken[0] !== ecken[1] && ecken[1] !== ecken[2] && ecken[2] !== ecken[0]) dreiecke.push(...ecken);
  }
  return { punkte, dreiecke, min, max };
}

/**
 * Schneidet das Teil auf mehreren Höhen waagerecht und zählt die Umrisse.
 * Gibt die größte gefundene Zahl zurück.
 */
function zaehleUmrisse({ punkte, dreiecke, min, max }) {
  let meiste = 0;
  // Krumme Anteile, damit die Schnitte nicht genau durch Eckpunkte gehen
  for (const anteil of [0.0213, 0.1117, 0.2331, 0.3719, 0.5077, 0.6413, 0.7729, 0.8887, 0.9791]) {
    const hoehe = min + (max - min) * anteil;
    // Jedes geschnittene Dreieck verbindet zwei seiner Kanten. Zusammenhängende Kanten
    // ergeben einen Umriss. "chef" zeigt für jede Kante auf einen Vertreter ihrer Gruppe.
    const chef = new Map();
    const finde = (kante) => {
      while (chef.get(kante) !== kante) {
        chef.set(kante, chef.get(chef.get(kante))); // Abkürzung für später
        kante = chef.get(kante);
      }
      return kante;
    };
    for (let i = 0; i < dreiecke.length; i += 3) {
      const geschnitten = [];
      for (let k = 0; k < 3; k++) {
        const p = dreiecke[i + k];
        const q = dreiecke[i + ((k + 1) % 3)];
        if (punkte[p * 3 + 1] > hoehe !== punkte[q * 3 + 1] > hoehe) {
          geschnitten.push(p < q ? `${p}_${q}` : `${q}_${p}`);
        }
      }
      if (geschnitten.length !== 2) continue;
      for (const kante of geschnitten) if (!chef.has(kante)) chef.set(kante, kante);
      chef.set(finde(geschnitten[0]), finde(geschnitten[1]));
    }
    const gruppen = new Set([...chef.keys()].map(finde));
    meiste = Math.max(meiste, gruppen.size);
  }
  return meiste;
}

/** Löst für jeden Punkt das kleine Gleichungssystem und gibt die verschobenen Punkte zurück. */
function verschiebeNachInnen(punkte, links, rechts, laengstens) {
  const innen = Float64Array.from(punkte);
  const matrix = new THREE.Matrix3();
  const weg = new THREE.Vector3();

  for (let p = 0; p < punkte.length / 3; p++) {
    const [xx, xy, xz, yy, yz, zz] = links.subarray(p * 6, p * 6 + 6);
    const summe = xx + yy + zz;
    if (summe === 0) continue;
    // Ein Hauch extra auf der Diagonale: Auf ebenen Flächen gibt es unendlich viele Lösungen,
    // so kommt die mit dem kürzesten Weg heraus
    const extra = summe * 3e-4;
    matrix.set(xx + extra, xy, xz, xy, yy + extra, yz, xz, yz, zz + extra).invert();
    weg.fromArray(rechts, p * 3).applyMatrix3(matrix);
    if (weg.length() > laengstens) weg.setLength(laengstens); // sehr spitze Ecken begrenzen
    innen[p * 3] += weg.x;
    innen[p * 3 + 1] += weg.y;
    innen[p * 3 + 2] += weg.z;
  }
  return innen;
}
