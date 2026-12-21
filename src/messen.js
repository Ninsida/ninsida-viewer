// messen.js – Abstände im Modell per Klick messen.
//
// Punkt zu Punkt:   zwei Klicks, rastet auf Ecken und Kanten ein (auch am Rand der Schnittfläche)
// Fläche zu Fläche: ein Klick, misst senkrecht zur Fläche bis zur gegenüberliegenden Fläche
//
// Grundlage ist "Raycasting": Ein Strahl geht von der Kamera durch den Mauszeiger in die Szene.
// three-mesh-bvh sortiert die Dreiecke vor, damit das auch bei großen Modellen schnell geht.

import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { inMm } from './masse.js';

// three-mesh-bvh in Three.js einklinken (so steht es in dessen Anleitung)
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const FANG_PIXEL = 12; // so nah muss der Zeiger an Ecke oder Kante sein, um einzurasten
const KANTEN_WINKEL = 20; // ab diesem Knick (Grad) zwischen zwei Dreiecken gilt es als Kante

const HINWEISE = {
  punkte: 'Klick auf den ersten Punkt.',
  flaechen: 'Klick auf eine Fläche. Gemessen wird senkrecht bis zur Fläche gegenüber.',
};

export function erstelleMessen({ szene, kamera, renderer, schnitt, panel, beschriftungen }) {
  const canvas = renderer.domElement;
  const artWahl = panel.querySelector('#messen-art');
  const hinweis = panel.querySelector('#messen-hinweis');

  let aktiv = false;
  let modell = null;
  let ersterPunkt = null; // beim Punkt-zu-Punkt-Messen: der schon gesetzte Punkt
  let stand = 'zusammen'; // Stellung der Explosionsansicht (siehe explosion.js)
  const messungen = []; // fertige Messungen: { linie, feld, mitte, stand }
  const kantenSpeicher = new Map(); // Teil → Kanten (nur einmal berechnen)
  const konturSpeicher = new Map(); // Teil → Rand der Schnittfläche

  const strahl = new THREE.Raycaster();
  const gruppe = new THREE.Group(); // alle Linien und Punkte des Messwerkzeugs
  szene.add(gruppe);

  const zeiger = erstellePunkt('#ffffff'); // zeigt, wo der nächste Klick landen würde
  const startPunkt = erstellePunkt('#5ce1e6');
  gruppe.add(zeiger, startPunkt);

  // --- Maus und Touch ---
  let gedrueckt = null;
  canvas.addEventListener('pointerdown', (e) => {
    gedrueckt = schnitt.griffBelegt() || e.button !== 0 ? null : { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!aktiv || !gedrueckt) return;
    // Nur ein echter Klick zählt. Wer zieht, dreht die Ansicht.
    const weg = Math.hypot(e.clientX - gedrueckt.x, e.clientY - gedrueckt.y);
    gedrueckt = null;
    if (weg < 5) klick(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!aktiv || e.buttons !== 0) return; // beim Drehen nicht rechnen
    const treffer = findeTreffer(e);
    zeiger.visible = treffer !== null;
    if (treffer) zeiger.position.copy(treffer.punkt);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && aktiv) beginneNeu();
  });
  artWahl.addEventListener('change', beginneNeu);
  panel.querySelector('#messen-loeschen').addEventListener('click', loescheAlle);

  function klick(e) {
    const treffer = findeTreffer(e);
    if (!treffer) return;
    if (artWahl.value === 'punkte') messePunkte(treffer);
    else messeFlaechen(treffer);
  }

  // --- Art 1: Punkt zu Punkt ---
  function messePunkte({ punkt }) {
    if (!ersterPunkt) {
      ersterPunkt = punkt;
      startPunkt.position.copy(punkt);
      startPunkt.visible = true;
      hinweis.textContent = 'Klick auf den zweiten Punkt (Esc = abbrechen).';
      return;
    }
    const a = ersterPunkt;
    const abstand = a.distanceTo(punkt);
    zeichneMessung(a, punkt, `${inMm(abstand, 2)} mm`, '#5ce1e6');
    beginneNeu();
    // Anteile in Druck-Achsen: X = Breite, Y = Tiefe, Z = Höhe
    const d = punkt.clone().sub(a);
    hinweis.textContent =
      `Abstand ${inMm(abstand, 2)} mm (Breite ${inMm(Math.abs(d.x), 2)} · ` +
      `Tiefe ${inMm(Math.abs(d.z), 2)} · Höhe ${inMm(Math.abs(d.y), 2)}).`;
  }

  // --- Art 2: Fläche zu Fläche ---
  function messeFlaechen({ punkt, normale }) {
    if (!normale) {
      hinweis.textContent = 'Das ist die Schnittfläche. Klick auf eine echte Fläche des Modells.';
      return;
    }
    const ergebnis = [];

    // Nach außen (weg vom Material): Steht dort eine andere Fläche, ist es ein Hohlraum oder Spalt
    const gegenueber = naechsteFlaeche(punkt, normale);
    if (gegenueber) {
      const text = `Weite ${inMm(gegenueber.distance, 2)} mm`;
      zeichneMessung(punkt, gegenueber.point, text, '#5ce1e6');
      ergebnis.push(text);
    }
    // Ins Material hinein bis zur anderen Seite: die Wandstärke an dieser Stelle
    const rueckseite = naechsteFlaeche(punkt, normale.clone().negate());
    if (rueckseite) {
      const text = `Wand ${inMm(rueckseite.distance, 2)} mm`;
      zeichneMessung(punkt, rueckseite.point, text, '#f2c14e');
      ergebnis.push(text);
    }
    hinweis.textContent = ergebnis.length
      ? `${ergebnis.join(' · ')}. Klick auf die nächste Fläche.`
      : 'Gegenüber wurde keine Fläche gefunden.';
  }

  /** Von einem Punkt aus in eine Richtung schauen, bis eine Fläche kommt. */
  function naechsteFlaeche(punkt, richtung) {
    // Ein Hauch Abstand, damit der Strahl nicht die angeklickte Fläche selbst trifft
    const luft = 0.001;
    strahl.set(punkt.clone().addScaledVector(richtung, luft), richtung);
    // Weggeschnittene Bereiche zählen hier mit: In echt ist das Material ja da
    const treffer = strahl.intersectObjects(sichtbareTeile(), false)[0];
    if (!treffer) return null;
    return { point: treffer.point, distance: treffer.distance + luft };
  }

  // --- Was liegt unter dem Mauszeiger? ---
  function findeTreffer(e) {
    if (schnitt.griffBelegt()) return null;
    const rahmen = canvas.getBoundingClientRect();
    // Mausposition in den Bereich -1 bis +1 umrechnen, so erwartet es Three.js
    const maus = new THREE.Vector2(
      ((e.clientX - rahmen.left) / rahmen.width) * 2 - 1,
      -((e.clientY - rahmen.top) / rahmen.height) * 2 + 1,
    );
    strahl.setFromCamera(maus, kamera);

    const teile = sichtbareTeile();
    const ebene = schnitt.ebene();
    // Weggeschnittenes ist unsichtbar und darf nicht getroffen werden
    const treffer = strahl
      .intersectObjects(teile, false)
      .filter((t) => !ebene || ebene.distanceToPoint(t.point) >= -1e-4);

    // Liegt die gefüllte Schnittfläche davor?
    const aufSchnitt = ebene && strahl.ray.intersectPlane(ebene, new THREE.Vector3());
    if (aufSchnitt) {
      const entfernung = aufSchnitt.distanceTo(strahl.ray.origin);
      if (!treffer[0] || entfernung < treffer[0].distance) {
        // Der Punkt liegt im Material, wenn der Strahl dahinter zuerst auf eine Innenseite trifft
        const teil = teile.find((kandidat) => {
          const erster = treffer.find((t) => t.object === kandidat);
          return erster && weltNormale(erster).dot(strahl.ray.direction) > 0;
        });
        if (teil) return { punkt: raste(aufSchnitt, teil, true), normale: null };
      }
    }

    if (!treffer[0]) return null;
    return {
      // Beim Flächenmessen nicht einrasten: Auf einer Kante gäbe es zwei Flächen zur Auswahl
      punkt: artWahl.value === 'punkte' ? raste(treffer[0].point, treffer[0].object, false) : treffer[0].point.clone(),
      normale: weltNormale(treffer[0]),
    };
  }

  /** Verschiebt den Punkt auf die nächste Ecke oder Kante, wenn eine nah genug ist. */
  function raste(punkt, teil, aufSchnitt) {
    // Fangradius von Pixeln in mm umrechnen: Weit entfernt ist ein Pixel mehr mm breit
    const entfernung = kamera.position.distanceTo(punkt);
    const mmProPixel =
      (2 * entfernung * Math.tan(THREE.MathUtils.degToRad(kamera.fov) / 2)) / canvas.clientHeight;
    const radius = FANG_PIXEL * mmProPixel;

    const ebene = schnitt.ebene();
    const lokal = teil.worldToLocal(punkt.clone());
    const beste = { ecke: null, eckeAbstand: radius, kante: null, kanteAbstand: radius * 0.7 };

    const pruefeEcke = (p) => {
      const abstand = p.distanceTo(lokal);
      if (abstand < beste.eckeAbstand && istSichtbar(p)) {
        beste.eckeAbstand = abstand;
        beste.ecke = p.clone();
      }
    };
    const istSichtbar = (p) =>
      !ebene || ebene.distanceToPoint(teil.localToWorld(p.clone())) >= -1e-3;

    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const linie = new THREE.Line3(a, b);
    const naechster = new THREE.Vector3();
    const pruefeKanten = (werte, mitEnden) => {
      for (let i = 0; i < werte.length; i += 6) {
        a.fromArray(werte, i);
        b.fromArray(werte, i + 3);
        linie.closestPointToPoint(lokal, true, naechster);
        const abstand = naechster.distanceTo(lokal);
        if (abstand < beste.kanteAbstand && istSichtbar(naechster)) {
          beste.kanteAbstand = abstand;
          beste.kante = naechster.clone();
        }
        if (mitEnden && abstand < radius) {
          pruefeEcke(a);
          pruefeEcke(b);
        }
      }
    };

    if (!aufSchnitt) pruefeKanten(kantenVon(teil), true);
    if (ebene) {
      const { rand, ecken } = konturVon(teil, ebene);
      pruefeKanten(rand, false);
      ecken.forEach(pruefeEcke);
    }

    const gefunden = beste.ecke || beste.kante; // Ecken haben Vorrang
    return gefunden ? teil.localToWorld(gefunden) : punkt.clone();
  }

  /** Echte Kanten eines Teils (nicht die Hilfslinien innerhalb ebener Flächen). */
  function kantenVon(teil) {
    if (!kantenSpeicher.has(teil)) {
      const kanten = new THREE.EdgesGeometry(teil.geometry, KANTEN_WINKEL);
      kantenSpeicher.set(teil, kanten.attributes.position.array);
      kanten.dispose();
    }
    return kantenSpeicher.get(teil);
  }

  /** Rand der Schnittfläche: Wo schneidet die Ebene die Dreiecke des Teils? */
  function konturVon(teil, ebene) {
    const gespeichert = konturSpeicher.get(teil);
    if (gespeichert && gespeichert.version === schnitt.version()) return gespeichert;

    // Ebene in die Koordinaten des Teils umrechnen, dann muss nicht jeder Eckpunkt umgerechnet werden
    const lokaleEbene = ebene.clone().applyMatrix4(teil.matrixWorld.clone().invert());
    const { position } = teil.geometry.attributes;
    const { index } = teil.geometry;
    const anzahl = index ? index.count : position.count;
    const rand = [];
    const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

    for (let i = 0; i < anzahl; i += 3) {
      for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k);
      const d = p.map((punkt) => lokaleEbene.distanceToPoint(punkt));
      const schnittpunkte = [];
      for (let k = 0; k < 3; k++) {
        const n = (k + 1) % 3;
        // Unterschiedliche Vorzeichen: Diese Dreiecksseite geht durch die Ebene
        if (d[k] >= 0 !== d[n] >= 0) schnittpunkte.push(p[k].clone().lerp(p[n], d[k] / (d[k] - d[n])));
      }
      if (schnittpunkte.length === 2) rand.push(...schnittpunkte[0].toArray(), ...schnittpunkte[1].toArray());
    }

    // Ecken der Schnittfläche liegen dort, wo echte Kanten durch die Ebene gehen
    const ecken = [];
    const kanten = kantenVon(teil);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let i = 0; i < kanten.length; i += 6) {
      a.fromArray(kanten, i);
      b.fromArray(kanten, i + 3);
      const da = lokaleEbene.distanceToPoint(a);
      const db = lokaleEbene.distanceToPoint(b);
      if (da >= 0 !== db >= 0) ecken.push(a.clone().lerp(b, da / (da - db)));
    }

    const ergebnis = { version: schnitt.version(), rand, ecken };
    konturSpeicher.set(teil, ergebnis);
    return ergebnis;
  }

  // --- Zeichnen ---
  function zeichneMessung(a, b, text, farbe) {
    const linie = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints([a, b]),
      new THREE.LineBasicMaterial({ color: farbe, depthTest: false, transparent: true }),
    );
    linie.renderOrder = 10000; // zuletzt zeichnen, damit nichts die Linie verdeckt
    const enden = new THREE.Points(linie.geometry, punktMaterial(farbe));
    enden.renderOrder = 10000;
    linie.add(enden);
    gruppe.add(linie);

    const feld = document.createElement('div');
    feld.className = 'beschriftung';
    feld.textContent = text;
    beschriftungen.appendChild(feld);

    messungen.push({ linie, feld, mitte: a.clone().lerp(b, 0.5), stand });
  }

  function loescheAlle() {
    for (const { linie, feld } of messungen) {
      gruppe.remove(linie);
      linie.geometry.dispose();
      linie.material.dispose();
      linie.children[0].material.dispose();
      feld.remove();
    }
    messungen.length = 0;
    beginneNeu();
  }

  function beginneNeu() {
    ersterPunkt = null;
    startPunkt.visible = false;
    zeiger.visible = false;
    hinweis.textContent = HINWEISE[artWahl.value];
  }

  function sichtbareTeile() {
    return modell ? modell.children.filter((teil) => teil.visible) : [];
  }

  /** Vorsortierung für schnelles Raycasting, erst wenn das Werkzeug wirklich gebraucht wird. */
  function bereiteVor() {
    for (const teil of modell.children) {
      if (!teil.geometry.boundsTree) teil.geometry.computeBoundsTree();
    }
  }

  return {
    setzeModell(neuesModell) {
      modell = neuesModell;
      kantenSpeicher.clear();
      konturSpeicher.clear();
      loescheAlle();
      if (aktiv) bereiteVor();
    },
    /** Ein Teil hat eine neue Form (Vasenmodus): Vorberechnetes und alte Messungen passen nicht mehr. */
    formGeaendert(teil) {
      kantenSpeicher.delete(teil);
      konturSpeicher.delete(teil);
      loescheAlle();
      if (aktiv) bereiteVor();
    },
    setzeAktiv(an) {
      aktiv = an;
      panel.hidden = !an;
      canvas.style.cursor = an ? 'crosshair' : '';
      beginneNeu(); // fertige Messungen bleiben stehen, bis man sie löscht
      if (an) bereiteVor();
    },
    /**
     * Die Teile stehen jetzt anders (Explosionsansicht). Eine Messung stimmt nur in der Stellung,
     * in der sie gemacht wurde. Sonst wird sie ausgeblendet und kommt danach wieder.
     */
    setzeStand(neuerStand) {
      if (neuerStand === stand) return;
      stand = neuerStand;
      beginneNeu();
      let versteckt = 0;
      for (const messung of messungen) {
        const passt = messung.stand === stand;
        messung.linie.visible = passt;
        messung.feld.hidden = !passt;
        if (!passt) versteckt++;
      }
      if (versteckt > 0) {
        hinweis.textContent += ` (Ausgeblendet, weil die Teile jetzt anders stehen: ${versteckt})`;
      }
    },
    /** In jeder Animationsrunde: Zahlen an die richtige Stelle auf dem Bildschirm schieben. */
    aktualisiere() {
      for (const { feld, mitte, stand: seinStand } of messungen) {
        if (seinStand !== stand) continue; // gerade ausgeblendet
        const p = mitte.clone().project(kamera); // 3D-Punkt → Bildschirm (-1 bis +1)
        feld.hidden = p.z > 1; // hinter der Kamera
        const x = ((p.x + 1) / 2) * canvas.clientWidth;
        const y = ((1 - p.y) / 2) * canvas.clientHeight;
        feld.style.transform = `translate(${x}px, ${y}px) translate(-50%, -150%)`; // knapp über der Linie
      }
    },
  };
}

/** Richtung, in die die getroffene Fläche zeigt (aus dem Material heraus). */
function weltNormale(treffer) {
  return treffer.face.normal.clone().transformDirection(treffer.object.matrixWorld);
}

function punktMaterial(farbe) {
  return new THREE.PointsMaterial({
    color: farbe,
    size: 7, // Pixel
    sizeAttenuation: false, // immer gleich groß, egal wie weit weg
    depthTest: false,
    transparent: true,
  });
}

function erstellePunkt(farbe) {
  const geometrie = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]);
  const punkt = new THREE.Points(geometrie, punktMaterial(farbe));
  punkt.renderOrder = 10001;
  punkt.visible = false;
  return punkt;
}
