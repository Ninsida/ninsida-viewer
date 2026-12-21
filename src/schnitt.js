// schnitt.js – Schneidet das Modell an einer Ebene auf und füllt die Schnittfläche aus.
//
// Die Datei selbst wird nicht verändert: Alles auf der einen Seite der Ebene wird nur nicht gezeichnet.
//
// So wird die Schnittfläche gefüllt (Trick mit dem "Stencil Buffer", einer Schablone):
//   1. Rückseiten des Teils zählen die Schablone hoch, Vorderseiten zählen sie herunter.
//   2. Wo am Ende nicht 0 steht, blickt man ins Innere des Materials.
//   3. Genau dort malen wir eine farbige Fläche auf die Schnittebene.

import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';

// Achsen wie im 3D-Druck: X = Breite, Y = Tiefe (von vorne nach hinten), Z = Höhe.
// "richtung" ist dieselbe Achse in Three.js. "weg" sagt, welche Seite entfernt wird:
// +1 = alles hinter der Ebene (in Achsenrichtung), -1 = alles davor. So blickt die Kamera auf den Schnitt.
const ACHSEN = {
  x: { richtung: new THREE.Vector3(1, 0, 0), weg: 1 },
  y: { richtung: new THREE.Vector3(0, 0, -1), weg: -1 },
  z: { richtung: new THREE.Vector3(0, 1, 0), weg: 1 },
};

/**
 * Baut das Schnitt-Werkzeug und verbindet es mit den Bedienelementen im Panel.
 */
export function erstelleSchnitt({ szene, kamera, renderer, steuerung, panel }) {
  renderer.localClippingEnabled = true; // erlaubt Schnittebenen pro Material (das Bett bleibt ganz)

  // Bedienelemente aus index.html
  const regler = panel.querySelector('#schnitt-regler');
  const anzeige = panel.querySelector('#schnitt-wert');
  const achsenWahl = panel.querySelector('#schnitt-achse');
  const tauschen = panel.querySelector('#schnitt-tauschen');
  const griffAn = panel.querySelector('#schnitt-griff');

  // Zustand des Werkzeugs
  let aktiv = false;
  let modell = null;
  let seite = 1; // -1 = andere Seite entfernen
  let position = 0; // Lage der Ebene, gemessen entlang "richtung"
  let version = 0; // zählt bei jeder Änderung hoch, damit messen.js Bescheid weiß
  const kiste = new THREE.Box3();
  const richtung = new THREE.Vector3(); // in diese Richtung schiebt der Regler die Ebene
  const bereich = { min: 0, max: 0 }; // wie weit das Modell in dieser Richtung reicht

  const ebene = new THREE.Plane();
  const flaechen = []; // pro Teil: { teil, schablonen, deckel }
  const gruppe = new THREE.Group();
  szene.add(gruppe);

  // --- Drehgriff: ein unsichtbarer Punkt auf der Ebene, den man an Ringen dreht ---
  const griff = new THREE.Object3D();
  szene.add(griff);
  const griffRinge = new TransformControls(kamera, renderer.domElement);
  griffRinge.setMode('rotate');
  griffRinge.setSize(0.7);
  szene.add(griffRinge.getHelper());
  // Während man am Griff zieht, darf sich die Ansicht nicht mitdrehen
  griffRinge.addEventListener('dragging-changed', (e) => (steuerung.enabled = !e.value));
  griffRinge.addEventListener('objectChange', () => {
    berechneRichtung();
    // Die Ebene dreht sich um den Griff, also geht sie weiterhin durch dessen Position
    position = griff.position.dot(richtung);
    berechneEbene();
  });

  // --- Bedienelemente ---
  regler.addEventListener('input', () => {
    position = bereich.min + Number(regler.value);
    berechneEbene();
  });
  achsenWahl.addEventListener('change', stelleMittig);
  tauschen.addEventListener('click', () => {
    seite = -seite;
    berechneEbene();
  });
  griffAn.addEventListener('change', zeigeGriff);

  // --- Gemerkte Schnitte ---
  let gemerkte = []; // { name, achse, seite, position, ort, drehung }
  const gemerktWahl = panel.querySelector('#schnitt-gemerkt');
  panel.querySelector('#schnitt-merken').addEventListener('click', () => {
    const name = prompt('Name für diesen Schnitt, z. B. „Deckel-Passung“:')?.trim();
    if (!name) return;
    gemerkte.push({
      name,
      achse: achsenWahl.value,
      seite,
      position,
      ort: griff.position.toArray(),
      drehung: griff.quaternion.toArray(),
    });
    zeigeGemerkte(gemerkte.length - 1);
  });
  panel.querySelector('#schnitt-vergessen').addEventListener('click', () => {
    if (gemerktWahl.value === '') return;
    gemerkte.splice(Number(gemerktWahl.value), 1);
    zeigeGemerkte();
  });
  gemerktWahl.addEventListener('change', () => {
    const schnitt = gemerkte[gemerktWahl.value];
    if (!schnitt) return;
    achsenWahl.value = schnitt.achse;
    seite = schnitt.seite;
    griff.position.fromArray(schnitt.ort);
    griff.quaternion.fromArray(schnitt.drehung);
    berechneRichtung();
    position = schnitt.position;
    berechneEbene();
  });
  function zeigeGemerkte(gewaehlt = '') {
    gemerktWahl.replaceChildren(
      new Option(gemerkte.length ? 'Gemerkte Schnitte' : 'Keine gemerkt', ''),
      ...gemerkte.map(({ name }, i) => new Option(name, i)),
    );
    gemerktWahl.value = gewaehlt;
  }
  zeigeGemerkte();

  /** Setzt die Ebene gerade und in die Mitte des Modells. */
  function stelleMittig() {
    griff.quaternion.identity(); // Drehung zurücksetzen
    kiste.getCenter(griff.position);
    berechneRichtung();
    position = (bereich.min + bereich.max) / 2;
    berechneEbene();
  }

  /** Richtung der Ebene und Länge des Reglers aus Achse und Griff-Drehung bestimmen. */
  function berechneRichtung() {
    richtung.copy(ACHSEN[achsenWahl.value].richtung).applyQuaternion(griff.quaternion);
    bereich.min = Infinity;
    bereich.max = -Infinity;
    // Alle 8 Ecken der Modell-Kiste prüfen: Wo liegt die erste, wo die letzte?
    for (const x of [kiste.min.x, kiste.max.x])
      for (const y of [kiste.min.y, kiste.max.y])
        for (const z of [kiste.min.z, kiste.max.z]) {
          const abstand = x * richtung.x + y * richtung.y + z * richtung.z;
          bereich.min = Math.min(bereich.min, abstand);
          bereich.max = Math.max(bereich.max, abstand);
        }
    regler.max = bereich.max - bereich.min;
  }

  /** Aus Richtung und Position die eigentliche Schnittebene berechnen. */
  function berechneEbene() {
    const wert = position - bereich.min;
    regler.value = wert;
    anzeige.textContent = `${wert.toFixed(1).replace('.', ',')} mm`;

    // Griff auf die Ebene nachziehen
    griff.position.addScaledVector(richtung, position - griff.position.dot(richtung));

    // THREE.Plane: sichtbar bleibt, was auf der Seite liegt, in die "normal" zeigt
    const weg = ACHSEN[achsenWahl.value].weg * seite;
    ebene.normal.copy(richtung).multiplyScalar(-weg);
    ebene.constant = weg * position;

    // Die Deckel (gefüllte Schnittflächen) auf die Ebene legen, groß genug für das ganze Modell
    const groesse = kiste.getSize(new THREE.Vector3()).length() * 3 + 10;
    for (const { deckel } of flaechen) {
      deckel.scale.setScalar(groesse);
      deckel.position.copy(griff.position);
      deckel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ebene.normal);
    }
    version++;
  }

  /** Griff nur zeigen, wenn der Schnitt an ist und "frei drehen" angehakt ist. */
  function zeigeGriff() {
    if (aktiv && modell && griffAn.checked) griffRinge.attach(griff);
    else griffRinge.detach();
  }

  /** Schnitt ein- oder ausschalten. */
  function setzeAktiv(an) {
    aktiv = an;
    panel.hidden = !an;
    gruppe.visible = an;
    for (const { teil } of flaechen) teil.material.clippingPlanes = an ? [ebene] : null;
    zeigeGriff();
    version++;
  }

  /** Nach dem Laden eines neuen Modells aufrufen. */
  function setzeModell(neuesModell) {
    // Alte Schnittflächen wegräumen (die Geometrie der Teile gehört uns nicht, die bleibt)
    for (const { schablonen, deckel } of flaechen) {
      schablonen.forEach((s) => s.material.dispose());
      deckel.geometry.dispose();
      deckel.material.dispose();
    }
    flaechen.length = 0;
    gruppe.clear();

    modell = neuesModell;
    messeKiste();

    modell.children.forEach((teil, nummer) => {
      const eintrag = baueSchnittflaeche(teil, nummer);
      flaechen.push(eintrag);
      gruppe.add(...eintrag.schablonen, eintrag.deckel);
    });

    seite = 1;
    stelleMittig();
    setzeAktiv(aktiv);
  }

  /** Kiste um alle sichtbaren Teile, so wie sie gerade stehen. */
  function messeKiste() {
    modell.updateMatrixWorld(true);
    const neu = new THREE.Box3();
    for (const teil of modell.children) if (teil.visible) neu.expandByObject(teil);
    if (!neu.isEmpty()) kiste.copy(neu); // alles ausgeblendet: alte Kiste behalten
  }

  /** Schablone und Deckel für ein einzelnes Teil. */
  function baueSchnittflaeche(teil, nummer) {
    const schablone = (welcheSeite, zaehlen) => {
      const mesh = new THREE.Mesh(
        teil.geometry,
        new THREE.MeshBasicMaterial({
          side: welcheSeite,
          clippingPlanes: [ebene],
          colorWrite: false, // unsichtbar, schreibt nur in die Schablone
          depthWrite: false,
          depthTest: false,
          stencilWrite: true,
          stencilFunc: THREE.AlwaysStencilFunc,
          stencilFail: zaehlen,
          stencilZFail: zaehlen,
          stencilZPass: zaehlen,
        }),
      );
      mesh.matrixAutoUpdate = false; // Lage kommt vom Original-Teil (siehe aktualisiere)
      mesh.renderOrder = nummer + 1; // Teile nacheinander, damit sich Schablonen nicht mischen
      return mesh;
    };

    const deckel = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1), // wird in berechneEbene passend vergrößert
      new THREE.MeshBasicMaterial({
        // etwas heller als das Teil, damit der Schnitt gut zu erkennen ist
        color: hellerAls(teil.material.color),
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: THREE.NotEqualStencilFunc, // nur malen, wo die Schablone nicht 0 ist
        stencilFail: THREE.ReplaceStencilOp,
        stencilZFail: THREE.ReplaceStencilOp,
        stencilZPass: THREE.ReplaceStencilOp,
      }),
    );
    deckel.renderOrder = nummer + 1.5; // direkt nach der Schablone dieses Teils
    deckel.onAfterRender = (r) => r.clearStencil(); // Schablone fürs nächste Teil leeren

    return {
      teil,
      deckel,
      schablonen: [
        schablone(THREE.BackSide, THREE.IncrementWrapStencilOp),
        schablone(THREE.FrontSide, THREE.DecrementWrapStencilOp),
      ],
    };
  }

  return {
    setzeModell,
    setzeAktiv,
    /** Gemerkte Schnitte für die Bibliothek lesen und wieder einsetzen. */
    exportiere: () => gemerkte,
    uebernimm(liste) {
      gemerkte = Array.isArray(liste) ? liste.filter((s) => ACHSEN[s.achse] && s.ort && s.drehung) : [];
      zeigeGemerkte();
    },
    /** Teile wurden bewegt oder ausgeblendet: Regler anpassen, die Ebene selbst bleibt, wo sie ist. */
    passeBereichAn() {
      messeKiste();
      berechneRichtung();
      berechneEbene();
    },
    /** In jeder Animationsrunde: ausgeblendete Teile bekommen auch keine Schnittfläche. */
    aktualisiere() {
      if (!aktiv) return;
      for (const { teil, schablonen, deckel } of flaechen) {
        deckel.visible = teil.visible;
        for (const s of schablonen) {
          s.visible = teil.visible;
          s.geometry = teil.geometry; // kann sich ändern (Vasenmodus)
          s.matrix.copy(teil.matrixWorld);
          s.matrixWorldNeedsUpdate = true;
        }
      }
    },
    /** Teile haben eine andere Farbe: Schnittflächen anpassen. "helligkeit" dunkelt sie nachts ab. */
    farbenGeaendert(helligkeit = 1) {
      for (const { teil, deckel } of flaechen) {
        deckel.material.color.copy(hellerAls(teil.material.color)).multiplyScalar(helligkeit);
      }
    },
    /** Die aktuelle Schnittebene oder null, wenn der Schnitt aus ist. */
    ebene: () => (aktiv ? ebene : null),
    version: () => version,
    /** true, wenn die Maus gerade auf einem Ring des Drehgriffs liegt. */
    griffBelegt: () => griffRinge.object !== undefined && griffRinge.axis !== null,
  };
}

/** Gleicher Farbton, nur heller. HSL = Farbton, Sättigung, Helligkeit (h, s, l). */
function hellerAls(farbe) {
  const hsl = farbe.getHSL({}, THREE.SRGBColorSpace);
  return new THREE.Color().setHSL(hsl.h, hsl.s, Math.min(hsl.l + 0.2, 0.95), THREE.SRGBColorSpace);
}
