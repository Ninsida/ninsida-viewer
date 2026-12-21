// druckcheck.js – Panel "Check": Überhänge, Wandstärke und Passung farbig markieren.
//
// Gerechnet wird in druckcheck-worker.js. Hier werden die Zahlen in Farben übersetzt.
// Darum ändern sich die Farben sofort, wenn man nur den Grenzwert verstellt.

import * as THREE from 'three';
import { inMm } from './masse.js';

// Druckrichtungen: welche Seite des Teils beim Drucken oben ist (Three.js-Achsen, y = oben)
const RICHTUNGEN = {
  oben: [0, 1, 0],
  kopf: [0, -1, 0],
  links: [-1, 0, 0],
  rechts: [1, 0, 0],
  vorne: [0, 0, 1],
  hinten: [0, 0, -1],
};

const FARBE = {
  neutral: new THREE.Color('#8b8f9a'),
  rot: new THREE.Color('#ff3b30'),
  gelb: new THREE.Color('#ffc53d'),
  gruen: new THREE.Color('#34c759'),
  blau: new THREE.Color('#3b82f6'),
  lila: new THREE.Color('#b45cff'),
};

const BERUEHRT = 0.02; // mm, wie im Worker: darunter gilt "liegt auf"
const UNGENAU = 0.005; // mm: Rundungsfehler, damit genau 0,3 nicht als zu eng gilt
const UNGENAU_WAND = 0.03; // mm: gebogene Wände bestehen aus flachen Dreiecken und schwanken etwas

/**
 * Pro Prüfung: Grenzwert, Legende und wie aus einem Wert eine Farbe wird.
 */
const PRUEFUNGEN = {
  ueberhang: {
    grenze: { name: 'Grenzwinkel (°)', wert: 45, min: 10, max: 89, schritt: 1 },
    legende: [['rot', 'braucht Stützen']],
    schlecht: (wert, grenze) => wert > grenze + 0.5,
    farbe: (wert, grenze) => (wert > grenze + 0.5 ? FARBE.rot : FARBE.neutral),
  },
  wand: {
    grenze: { name: 'Mindestens (mm)', wert: 0.8, min: 0.1, max: 10, schritt: 0.1 },
    legende: [['rot', 'zu dünn'], ['gelb', 'knapp'], ['gruen', 'bis 3-fach'], ['neutral', 'dicker']],
    schlecht: (wert, grenze) => wert < grenze - UNGENAU_WAND,
    farbe: (wert, grenze) => {
      if (wert < grenze - UNGENAU_WAND) return FARBE.rot;
      if (wert < grenze * 1.5) return FARBE.gelb;
      return wert < grenze * 3 ? FARBE.gruen : FARBE.neutral;
    },
  },
  passung: {
    grenze: { name: 'Spiel mindestens (mm)', wert: 0.3, min: 0.05, max: 2, schritt: 0.05 },
    legende: [
      ['lila', 'überschneidet sich'],
      ['blau', 'liegt auf'],
      ['rot', 'zu eng'],
      ['gelb', 'knapp'],
      ['gruen', 'passt'],
    ],
    schlecht: (wert, grenze) => wert < 0 || (wert > BERUEHRT && wert < grenze - UNGENAU),
    farbe: (wert, grenze) => {
      if (wert < 0) return FARBE.lila;
      if (wert <= BERUEHRT) return FARBE.blau;
      if (wert < grenze - UNGENAU) return FARBE.rot;
      if (wert < grenze * 1.5) return FARBE.gelb;
      return wert < 3 ? FARBE.gruen : FARBE.neutral;
    },
  },
};

export function erstelleDruckcheck({ szene, panel, beiSchalten }) {
  const finde = (name) => panel.querySelector(`#check-${name}`);
  const artWahl = finde('art');
  const grenzeFeld = finde('grenze');
  const teilWahl = finde('teil');
  const richtungWahl = finde('richtung');
  const wahlA = finde('a');
  const wahlB = finde('b');
  const ergebnisFeld = finde('ergebnis');

  let aktiv = false;
  let modell = null;
  let worker = null;
  let ergebnis = null; // letzte Antwort des Workers
  let bilder = []; // eingefärbte Meshes: { teil, mesh, werte }
  const grenzen = Object.fromEntries(Object.entries(PRUEFUNGEN).map(([art, p]) => [art, p.grenze.wert]));
  const richtungen = new Map(); // Teil → Name der Druckrichtung

  const gruppe = new THREE.Group();
  szene.add(gruppe);
  // Punkt an der engsten Stelle der Passung
  const engstelle = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]),
    new THREE.PointsMaterial({ color: '#ffffff', size: 10, sizeAttenuation: false, depthTest: false, transparent: true }),
  );
  engstelle.renderOrder = 10000;
  gruppe.add(engstelle);

  // ---------- Bedienelemente ----------
  artWahl.addEventListener('change', () => {
    zeigeFelder();
    pruefe();
  });
  grenzeFeld.addEventListener('input', () => {
    const zahl = Number(grenzeFeld.value);
    if (!(zahl > 0)) return; // beim Tippen kurz leer
    grenzen[artWahl.value] = zahl;
    faerbe(); // nur neu einfärben, nicht neu rechnen
  });
  teilWahl.addEventListener('change', zeigeRichtung);
  richtungWahl.addEventListener('change', () => {
    const betroffen = teilWahl.value === 'alle' ? modell.children : [modell.children[teilWahl.value]];
    for (const teil of betroffen) richtungen.set(teil, richtungWahl.value);
    pruefe();
  });
  wahlA.addEventListener('change', pruefe);
  wahlB.addEventListener('change', pruefe);

  /** Felder und Legende passend zur gewählten Prüfung zeigen. */
  function zeigeFelder() {
    const art = artWahl.value;
    const { grenze, legende } = PRUEFUNGEN[art];
    finde('grenze-name').textContent = grenze.name;
    Object.assign(grenzeFeld, { min: grenze.min, max: grenze.max, step: grenze.schritt, value: grenzen[art] });
    finde('druckrichtung').hidden = art === 'passung';
    finde('paar').hidden = art !== 'passung';
    finde('legende').replaceChildren(
      ...legende.map(([farbe, text]) => {
        const eintrag = document.createElement('span');
        const punkt = document.createElement('span');
        punkt.className = 'farbpunkt';
        punkt.style.background = `#${FARBE[farbe].getHexString()}`;
        eintrag.append(punkt, text);
        return eintrag;
      }),
    );
  }

  function richtungVon(teil) {
    // Im Panel "Druck" als kopfüber markierte Teile gleich richtig herum prüfen
    return richtungen.get(teil) ?? (teil.userData.teil.vase?.kopfueber ? 'kopf' : 'oben');
  }
  function zeigeRichtung() {
    richtungWahl.value = richtungVon(modell.children[teilWahl.value === 'alle' ? 0 : teilWahl.value]);
  }

  // ---------- Rechnen lassen ----------
  function pruefe() {
    halteAn();
    if (!aktiv) return;
    const art = artWahl.value;
    let nummern = modell.children.map((_, i) => i).filter((i) => modell.children[i].visible);
    if (art === 'passung') {
      nummern = [Number(wahlA.value), Number(wahlB.value)];
      if (modell.children.length < 2) {
        ergebnisFeld.textContent = 'Für die Passung braucht es mindestens zwei Teile.';
        return;
      }
      if (nummern[0] === nummern[1]) {
        ergebnisFeld.textContent = 'Wähl zwei verschiedene Teile.';
        return;
      }
    }

    // Kopie der Eckpunkte schicken. Die Teile zählen immer in zusammengebauter Lage,
    // auch wenn die Explosionsansicht sie gerade auseinanderzieht.
    const teile = nummern.map((nummer) => ({
      nummer,
      punkte: new Float32Array(modell.children[nummer].geometry.attributes.position.array),
      oben: RICHTUNGEN[richtungVon(modell.children[nummer])],
    }));

    ergebnisFeld.textContent = 'Prüfe …';
    // So findet Vite die Worker-Datei auch in der fertig gebauten Seite
    worker = new Worker(new URL('./druckcheck-worker.js', import.meta.url), { type: 'module' });
    worker.onerror = () => {
      halteAn();
      ergebnisFeld.textContent = 'Die Prüfung ist fehlgeschlagen.';
    };
    worker.onmessage = ({ data }) => {
      if (data.fortschritt !== undefined) {
        ergebnisFeld.textContent = `Prüfe … ${Math.round(data.fortschritt * 100)} %`;
        return;
      }
      worker.terminate();
      worker = null;
      if (data.fehler) {
        console.error(data.fehler);
        ergebnisFeld.textContent = 'Die Prüfung ist fehlgeschlagen.';
        return;
      }
      ergebnis = data;
      baueBilder();
      faerbe();
    };
    worker.postMessage({ art, teile }, teile.map((teil) => teil.punkte.buffer)); // übergeben statt kopieren
  }

  /** Laufende Prüfung abbrechen und alte Farben wegräumen. */
  function halteAn() {
    worker?.terminate();
    worker = null;
    ergebnis = null;
    for (const { teil, mesh } of bilder) {
      teil.material.visible = true;
      gruppe.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    bilder = [];
    engstelle.visible = false;
  }

  // ---------- Anzeigen ----------
  /** Für jedes geprüfte Teil ein eigenes Mesh mit Farben. Das Original wird solange versteckt. */
  function baueBilder() {
    bilder = ergebnis.teile.map(({ nummer, punkte, werte }) => {
      const geometrie = new THREE.BufferGeometry();
      geometrie.setAttribute('position', new THREE.BufferAttribute(punkte, 3));
      geometrie.setAttribute('color', new THREE.BufferAttribute(new Float32Array(punkte.length), 3));
      geometrie.computeVertexNormals();
      const mesh = new THREE.Mesh(
        geometrie,
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, toneMapped: false }),
      );
      mesh.matrixAutoUpdate = false; // Lage kommt vom Original (siehe aktualisiere)
      gruppe.add(mesh);
      return { teil: modell.children[nummer], mesh, werte };
    });
  }

  function faerbe() {
    if (!ergebnis) return;
    const art = artWahl.value;
    const grenze = grenzen[art];
    const { farbe } = PRUEFUNGEN[art];
    for (const { mesh, werte } of bilder) {
      const farben = mesh.geometry.attributes.color;
      werte.forEach((wert, i) => {
        const { r, g, b } = farbe(wert, grenze);
        farben.setXYZ(i, r, g, b);
      });
      farben.needsUpdate = true;
    }
    ergebnisFeld.replaceChildren(...beschreibe(art, grenze).map(zeile));
  }

  function zeile(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div;
  }

  /** Ergebnis in Worten. */
  function beschreibe(art, grenze) {
    if (art === 'passung') return beschreibePassung(grenze);

    const zeilen = [];
    for (const { teil, mesh, werte } of bilder) {
      const { schlechteFlaeche, anteil, typisch } = werteAus(mesh, werte, art, grenze);
      if (anteil < 0.0005) continue; // weniger als 0,05 %: einzelne Kanten, kein echtes Problem
      const flaeche = `${inMm(schlechteFlaeche / 100, 1)} cm² (${inMm(anteil * 100, 1)} %)`;
      zeilen.push(
        art === 'ueberhang'
          ? `${teil.name}: ${flaeche} hängen über`
          : `${teil.name}: ${flaeche} zu dünn, typisch ${inMm(typisch, 2)} mm`,
      );
    }
    if (zeilen.length > 0) return zeilen;
    return [art === 'ueberhang' ? `Keine Überhänge über ${grenze}°.` : `Alle Wände sind mindestens ${inMm(grenze, 2)} mm dick.`];
  }

  /** Flächen zusammenzählen. "typisch": Die Hälfte der schlechten Fläche ist dünner als dieser Wert. */
  function werteAus(mesh, werte, art, grenze) {
    const punkte = mesh.geometry.attributes.position;
    const { schlecht } = PRUEFUNGEN[art];
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const duenn = [];
    let gesamt = 0;
    let schlechteFlaeche = 0;
    for (let i = 0; i < werte.length; i += 3) {
      a.fromBufferAttribute(punkte, i);
      b.fromBufferAttribute(punkte, i + 1).sub(a);
      c.fromBufferAttribute(punkte, i + 2).sub(a);
      const flaeche = b.cross(c).length() / 2;
      gesamt += flaeche;
      for (let k = i; k < i + 3; k++) {
        if (!schlecht(werte[k], grenze)) continue;
        schlechteFlaeche += flaeche / 3;
        duenn.push([werte[k], flaeche / 3]);
      }
    }
    duenn.sort((x, y) => x[0] - y[0]);
    let summe = 0;
    const typisch = duenn.find(([, flaeche]) => (summe += flaeche) >= schlechteFlaeche / 2)?.[0] ?? 0;
    return { schlechteFlaeche, anteil: schlechteFlaeche / gesamt, typisch };
  }

  function beschreibePassung(grenze) {
    const { kleinster, ort } = ergebnis;
    if (kleinster === Infinity) return ['🟢 Die Teile sind mehr als 3 mm voneinander entfernt.'];
    if (ort) {
      engstelle.position.fromArray(ort);
      engstelle.position.add(modell.position);
    }
    if (kleinster < 0) {
      return [`🔴 Die Teile überschneiden sich, bis zu ${inMm(-kleinster, 2)} mm tief.`];
    }
    const zuEng = bilder.some(({ werte }) => werte.some((wert) => PRUEFUNGEN.passung.schlecht(wert, grenze)));
    if (kleinster <= BERUEHRT) {
      return [
        'Die Teile liegen aufeinander (blau).',
        zuEng ? `🔴 Rundherum gibt es Stellen unter ${inMm(grenze, 2)} mm.` : '🟢 Sonst ist überall genug Spiel.',
      ];
    }
    const ampel = kleinster < grenze - UNGENAU ? '🔴 Zu eng' : kleinster < grenze * 1.5 ? '🟡 Knapp' : '🟢 Passt';
    return [`${ampel}: kleinster Abstand ${inMm(kleinster, 2)} mm (weißer Punkt).`];
  }

  zeigeFelder();

  return {
    setzeModell(neuesModell) {
      halteAn();
      modell = neuesModell;
      richtungen.clear();
      const namen = () => modell.children.map((teil, i) => new Option(teil.name || `Teil ${i + 1}`, i));
      teilWahl.replaceChildren(new Option('Alle Teile', 'alle'), ...namen());
      wahlA.replaceChildren(...namen());
      wahlB.replaceChildren(...namen());
      wahlB.selectedIndex = Math.min(1, modell.children.length - 1);
      zeigeRichtung();
      pruefe();
    },
    setzeAktiv(an) {
      aktiv = an;
      panel.hidden = !an;
      gruppe.visible = an;
      beiSchalten(an);
      pruefe(); // räumt beim Ausschalten auch auf
    },
    istAktiv: () => aktiv,
    /** Ein Teil hat eine neue Form (Vasenmodus). */
    formGeaendert() {
      zeigeRichtung();
      pruefe();
    },
    /** In jeder Animationsrunde: Lage, Sichtbarkeit und Schnitt vom Original übernehmen. */
    aktualisiere() {
      for (const { teil, mesh } of bilder) {
        teil.material.visible = false;
        mesh.visible = teil.visible;
        mesh.material.clippingPlanes = teil.material.clippingPlanes;
        mesh.matrix.copy(teil.matrixWorld);
        mesh.matrixWorldNeedsUpdate = true;
      }
      // Der Punkt stimmt nur, solange die Teile zusammengebaut sind
      engstelle.visible =
        Boolean(ergebnis?.ort) && ergebnis.kleinster !== Infinity && bilder.every(({ teil }) => teil.position.lengthSq() === 0);
    },
  };
}
