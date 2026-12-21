// lichtweg.js – Verfolgt Lichtstrahlen von einer Lampe durch die Teile.
//
// Die Frage ist immer: Durch wie viel Filament muss das Licht bis zu einem Punkt?
// Das Ergebnis ist eine Zahl ("Lichtweg"): Millimeter Material mal Dichte des Filaments.
// 0 = freie Sicht. Pro 1,0 mehr kommt nur noch etwa ein Drittel des Lichts an.
//
// Das ist eine Annäherung: Echtes Licht wird im Filament auch gestreut und abgelenkt.

import * as THREE from 'three';
import { bereiteStrahlenVor } from './bvh.js';
import { lichtDichte } from './filament.js';

const strahl = new THREE.Raycaster();
const STREUUNG = 0.35; // Anteil des Lichts, das im Inneren herumgeworfen wird (Schätzwert)

/**
 * Lichtweg entlang eines Strahls. Ergebnis: { weg, eigener, teil }
 *   weg      durch alle Teile zusammen
 *   eigener  nur durch "zielTeil"
 *   teil     das letzte durchquerte Teil
 */
function verfolge(teile, start, richtung, laenge, zielTeil = null) {
  strahl.set(start, richtung);
  strahl.far = laenge;
  strahl.firstHitOnly = false; // hier zählt jeder Treffer
  let weg = 0;
  let eigener = 0;
  let letztes = null;
  let weiteste = -1;

  for (const teil of teile) {
    const treffer = strahl.intersectObject(teil, false); // nach Entfernung sortiert
    if (treffer.length === 0) continue;

    // Immer von einer Vorderseite (hinein) bis zur nächsten Rückseite (heraus) zählen
    let hineinBei = null;
    let material = 0;
    treffer.forEach((t, i) => {
      const hinein = t.face.normal.dot(richtung) < 0;
      if (hinein && hineinBei === null) hineinBei = t.distance;
      if (!hinein) {
        if (hineinBei !== null) material += t.distance - hineinBei;
        else if (i === 0) material += t.distance; // Start lag schon im Material
        hineinBei = null;
      }
    });
    if (hineinBei !== null && laenge < Infinity) material += laenge - hineinBei; // Ziel liegt im Material

    if (material > 0) {
      const stueck = material * lichtDichte(teil.userData.teil.filament);
      weg += stueck;
      if (teil === zielTeil) eigener += stueck;
      const ende = treffer[treffer.length - 1].distance;
      if (ende > weiteste) {
        weiteste = ende;
        letztes = teil;
      }
    }
  }
  return { weg, eigener, teil: letztes };
}

/**
 * Gibt dem Browser kurz Zeit zum Zeichnen. setTimeout würde er bei verdecktem Fenster stark
 * bremsen, eine Nachricht an sich selbst nicht.
 */
function kurzePause() {
  return new Promise((weiter) => {
    const kanal = new MessageChannel();
    kanal.port1.onmessage = () => {
      kanal.port1.close();
      weiter();
    };
    kanal.port2.postMessage(null);
  });
}

/** n Richtungen, gleichmäßig über eine Kugel verteilt (Fibonacci-Spirale, wie bei Sonnenblumenkernen). */
function richtungen(n) {
  const goldenerWinkel = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - ((i + 0.5) / n) * 2;
    const radius = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(goldenerWinkel * i) * radius, y, Math.sin(goldenerWinkel * i) * radius);
  });
}

/**
 * Berechnet für jeden Eckpunkt aller Teile den Lichtweg zu jeder Lampe und speichert ihn in der
 * Geometrie (Attribut "lichtweg", 4 Zahlen für bis zu 4 Lampen). Der Shader macht daraus das Glühen.
 *
 * "lampen" ist eine Liste von { ort, radius }. Eine echte Birne ist kein Punkt: Von mehreren Stellen
 * ihrer Oberfläche wird geschaut, dadurch bekommen Schatten auf dem Schirm weiche Ränder.
 *
 * Damit die Seite nicht einfriert, wird in kleinen Häppchen gerechnet.
 * "abgebrochen()" sagt, ob inzwischen etwas Neueres zu rechnen ist.
 */
export async function berechneLichtwege(teile, lampen, abgebrochen) {
  bereiteStrahlenVor(teile);
  const ziel = new THREE.Vector3();
  const richtung = new THREE.Vector3();
  const punkte = teile.reduce((summe, teil) => summe + teil.geometry.attributes.position.count, 0);
  const proLampe = punkte > 600000 ? 1 : 6; // sehr feine Modelle: weniger Strahlen, sonst dauert es zu lange
  const starts = lampen.map(({ ort, radius }) =>
    proLampe === 1 ? [ort] : richtungen(proLampe).map((r) => r.multiplyScalar(radius).add(ort)),
  );
  let pause = performance.now();

  for (const teil of teile) {
    const { position } = teil.geometry.attributes;
    const werte = new Float32Array(position.count * 4);
    const ecken = findeEcken(teil, lampen);

    for (let i = 0; i < position.count; i++) {
      for (let k = 0; k < lampen.length; k++) {
        // Seite zur Lampe hin: Dort glüht nichts, das Licht trifft direkt auf (Wert bleibt 0)
        if (!ecken.abgewandt[k][i]) continue;

        // Glatte Stelle: Der Punkt gehört zu mehreren Dreiecken, einmal rechnen reicht.
        // Rand (z. B. eines Lochs): etwas ins Dreieck hineinrücken, sonst zählt das Licht aus dem Loch mit.
        const erster = ecken.erster[i];
        const rand = ecken.rand[k][erster];
        if (!rand && erster !== i && ecken.abgewandt[k][erster]) {
          werte[i * 4 + k] = werte[erster * 4 + k];
          continue;
        }
        ziel.fromBufferAttribute(position, i);
        if (rand) rueckeHinein(ziel, position, i);
        ziel.applyMatrix4(teil.matrixWorld);
        werte[i * 4 + k] = lichtwegZu(ziel, teil, lampen[k].ort, starts[k]);
      }

      // Alle 20 Millisekunden dem Browser Zeit zum Zeichnen geben
      if (performance.now() - pause > 20) {
        await kurzePause();
        if (abgebrochen()) return false;
        pause = performance.now();
      }
    }
    teil.geometry.setAttribute('lichtweg', new THREE.BufferAttribute(werte, 4));
  }
  return true;

  /** Lichtweg von einer Lampe zu einem Punkt, gemittelt über mehrere Stellen der Birne. */
  function lichtwegZu(punkt, teil, ort, stellen) {
    // Erst nur das eigene Teil prüfen, das spart die meisten Strahlen.
    // Über 4,6 kommt weniger als ein Hundertstel durch, dann ist der genaue Wert egal.
    richtung.copy(punkt).sub(ort);
    const abstand = richtung.length();
    richtung.divideScalar(abstand);
    const probe = verfolge([teil], ort, richtung, abstand - 0.01, teil).eigener;
    if (probe > 4.6) return probe;

    let licht = 0;
    for (const stelle of stellen) {
      richtung.copy(punkt).sub(stelle);
      const entfernung = richtung.length();
      richtung.divideScalar(entfernung);
      // Kurz vor dem Punkt aufhören, sonst zählt seine eigene Fläche als Hindernis
      const { weg, eigener } = verfolge(teile, stelle, richtung, entfernung - 0.01, teil);
      // Ein Teil des Lichts wird im Schirm hin- und hergeworfen und kommt um Hindernisse
      // herum. Es muss nur noch durch die eigene Wand.
      licht += (1 - STREUUNG) * Math.exp(-weg) + STREUUNG * Math.exp(-eigener);
    }
    // Zurück in einen Lichtweg umrechnen, der Shader rechnet damit weiter
    return -Math.log(Math.max(licht / stellen.length, 1e-9));
  }
}

/**
 * Bereitet die Eckpunkte eines Teils vor. Ergebnis pro Eckpunkt:
 *   erster     Nummer des ersten Eckpunkts an derselben Stelle
 *   abgewandt  pro Lampe: zeigt das Dreieck von der Lampe weg?
 *   rand       pro Lampe: treffen hier zu- und abgewandte Dreiecke aufeinander? (nur beim "ersten")
 */
function findeEcken(teil, lampen) {
  const { position } = teil.geometry.attributes;
  const erster = new Uint32Array(position.count);
  const bekannt = new Map();
  for (let i = 0; i < position.count; i++) {
    const name = `${position.getX(i).toFixed(3)}_${position.getY(i).toFixed(3)}_${position.getZ(i).toFixed(3)}`;
    if (!bekannt.has(name)) bekannt.set(name, i);
    erster[i] = bekannt.get(name);
  }

  const abgewandt = lampen.map(() => new Uint8Array(position.count));
  const rand = lampen.map(() => new Uint8Array(position.count));
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const nachLokal = teil.matrixWorld.clone().invert();
  lampen.forEach(({ ort }, k) => {
    const lampe = ort.clone().applyMatrix4(nachLokal);
    const gesehen = new Uint8Array(position.count); // 1 = zugewandt, 2 = abgewandt, 3 = beides
    for (let i = 0; i < position.count; i += 3) {
      a.fromBufferAttribute(position, i);
      b.fromBufferAttribute(position, i + 1).sub(a);
      c.fromBufferAttribute(position, i + 2).sub(a);
      const weg = b.cross(c).dot(a.sub(lampe)) > 0;
      for (let j = i; j < i + 3; j++) {
        abgewandt[k][j] = weg ? 1 : 0;
        gesehen[erster[j]] |= weg ? 2 : 1;
      }
    }
    for (let i = 0; i < position.count; i++) rand[k][i] = gesehen[i] === 3 ? 1 : 0;
  });
  return { erster, abgewandt, rand };
}

/** Schiebt eine Ecke ein kleines Stück (höchstens 0,5 mm) zur Mitte ihres Dreiecks. */
function rueckeHinein(punkt, position, i) {
  const start = i - (i % 3);
  const mitte = new THREE.Vector3();
  const ecke = new THREE.Vector3();
  for (let j = start; j < start + 3; j++) mitte.add(ecke.fromBufferAttribute(position, j));
  mitte.divideScalar(3).sub(punkt);
  punkt.addScaledVector(mitte, Math.min(0.3, 0.5 / Math.max(mitte.length(), 1e-6)));
}

/**
 * Wie viel Licht dringt insgesamt durchs Filament in den Raum, und in welcher Farbe?
 * Ergebnis: THREE.Color, 0 = nichts, 1 = alles. Freie Öffnungen zählen nicht mit,
 * deren Licht kommt direkt von der Lampe.
 */
export function durchgelassenesLicht(teile, ort) {
  bereiteStrahlenVor(teile);
  const alle = richtungen(300);
  const summe = new THREE.Color(0, 0, 0);
  for (const richtung of alle) {
    const { weg, teil } = verfolge(teile, ort, richtung, Infinity);
    if (!teil) continue;
    const anteil = Math.exp(-weg) / alle.length;
    const farbe = teil.material.color; // das Licht nimmt die Farbe des Filaments an
    // Hoch 0,6: Dünnes Filament färbt das Licht schwächer, als die Rolle aussieht (wie im Shader)
    summe.r += farbe.r ** 0.6 * anteil;
    summe.g += farbe.g ** 0.6 * anteil;
    summe.b += farbe.b ** 0.6 * anteil;
  }
  return summe;
}

/**
 * Sucht einen guten Platz für die Lampe: frei (nicht im Material), möglichst rundum von
 * Teilen umgeben und mit viel Abstand zu den Wänden. Gibt null zurück, wenn es keinen gibt.
 */
export function schlageLampenortVor(teile) {
  bereiteStrahlenVor(teile);
  const kiste = new THREE.Box3();
  for (const teil of teile) kiste.expandByObject(teil);
  if (kiste.isEmpty()) return null;
  const groesse = kiste.getSize(new THREE.Vector3());
  const halbeBreite = Math.min(groesse.x, groesse.z) / 2;
  strahl.firstHitOnly = true; // hier reicht der erste Treffer, das ist schneller
  const fuehler = richtungen(26); // in diese Richtungen wird von jedem Punkt aus getastet

  function bewerte(ort) {
    let umgeben = 0;
    let naechste = halbeBreite;
    for (const richtung of fuehler) {
      strahl.set(ort, richtung);
      strahl.far = Infinity;
      let erster = null;
      for (const teil of teile) {
        const treffer = strahl.intersectObject(teil, false)[0];
        if (treffer && (!erster || treffer.distance < erster.distance)) erster = treffer;
      }
      if (!erster) continue; // freie Sicht nach draußen
      // Trifft der Strahl zuerst auf eine Innenseite, steckt der Punkt im Material
      if (erster.face.normal.dot(richtung) > 0) return 0;
      umgeben++;
      naechste = Math.min(naechste, erster.distance);
    }
    const anteil = umgeben / fuehler.length;
    if (anteil < 0.4) return 0; // zu offen: Das ist kein "Inneres"
    return anteil * anteil * Math.sqrt(naechste / halbeBreite);
  }

  // Erst grob im Raster suchen, dann um den besten Punkt herum immer feiner
  let bester = null;
  let besteNote = 0;
  const versuche = (ort, bonus = 1) => {
    const note = bewerte(ort) * bonus;
    if (note > besteNote) {
      besteNote = note;
      bester = ort;
    }
  };
  const SCHRITTE = 9;
  for (let x = 1; x < SCHRITTE; x++)
    for (let y = 1; y < SCHRITTE * 2; y++)
      for (let z = 1; z < SCHRITTE; z++) {
        versuche(
          new THREE.Vector3(x / SCHRITTE, y / (SCHRITTE * 2), z / SCHRITTE).multiply(groesse).add(kiste.min),
        );
      }
  if (!bester) return null;
  // Lampen sind meist rund: Die Mittelachse bekommt einen Bonus, wenn dort Platz ist
  const mitte = kiste.getCenter(new THREE.Vector3());
  for (let y = 1; y < SCHRITTE * 4; y++) {
    versuche(new THREE.Vector3(mitte.x, kiste.min.y + (groesse.y * y) / (SCHRITTE * 4), mitte.z), 1.3);
  }
  return bester;
}
