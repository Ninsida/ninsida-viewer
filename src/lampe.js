// lampe.js – Werkzeug "Licht": zeigt das Modell als leuchtende Lampe in einem Raum.
//
// Jede Lichtquelle besteht aus drei Dingen:
//   direkt   Licht, das frei in den Raum fällt. Wirft Schatten und Muster an Wand und Boden.
//   durch    Licht, das durchs Filament dringt. Weich, in Filamentfarbe, ohne eigene Schatten.
//   birne    eine kleine leuchtende Kugel, damit man die Lampe selbst sieht.
// Dazu kommt das Glühen der Wände. Das macht der Shader in druck-material.js.

import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { gemeinsam, MAX_LAMPEN } from './druck-material.js';
import { berechneLichtwege, durchgelassenesLicht, schlageLampenortVor } from './lichtweg.js';
import { erstelleRaum } from './raum.js';
import { lies, schreib } from './speicher.js';

// Übliche Leuchtmittel. Lumen = Helligkeit, Kelvin = Lichtfarbe, radius = Größe der Birne in mm
const LEUCHTMITTEL = {
  e27: { name: 'E27 Birne (LED A60)', lumen: 806, kelvin: 2700, radius: 30 },
  e14: { name: 'E14 Kerzenbirne', lumen: 470, kelvin: 2700, radius: 17 },
  modul: { name: 'LED-Modul / Streifenstück', lumen: 200, kelvin: 3000, radius: 6 },
  kerze: { name: 'LED-Kerze', lumen: 10, kelvin: 2000, radius: 5 },
};

const BEZUG = 806; // Lumen einer normalen E27-Birne

export function erstelleLampe({ szene, kamera, renderer, steuerung, panel, tageslicht, beiSchalten, beiRaumlicht }) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // Schatten nur neu rechnen, wenn sich etwas geändert hat

  const finde = (name) => panel.querySelector(`#licht-${name}`);
  const raumRegler = finde('raum');
  const quellenWahl = finde('quelle');
  const artWahl = finde('art');
  const kelvinRegler = finde('kelvin');
  const lumenRegler = finde('lumen');
  const griffAn = finde('griff');
  const hinweis = finde('hinweis');
  const rechnet = finde('rechnet');
  const ortFelder = { x: finde('x'), y: finde('y'), z: finde('z') };
  artWahl.append(...Object.entries(LEUCHTMITTEL).map(([wert, { name }]) => new Option(name, wert)));

  let aktiv = false;
  let modell = null;
  let modellName = '';
  // { art, kelvin, lumen, ort: Vector3, automatisch }, automatisch = Vorschlag, noch nicht verschoben
  let quellen = [];
  let gewaehlt = 0;
  let wandAbstand = 100;

  const raum = erstelleRaum(szene);
  const gruppe = new THREE.Group();
  gruppe.visible = false;
  szene.add(gruppe);
  // Licht, das von Wänden und Boden zurückkommt und auch Schattenseiten etwas aufhellt
  const streulicht = new THREE.AmbientLight();
  gruppe.add(streulicht);
  const lichter = []; // passend zu "quellen": { direkt, durch, birne }

  // Grundwerte des Tageslichts merken, der Regler "Raumlicht" dunkelt sie ab
  const grundwerte = tageslicht.map((licht) => licht.intensity);
  const himmel = szene.background.clone();

  // ---------- Griff zum Verschieben ----------
  const griff = new THREE.Object3D();
  szene.add(griff);
  const pfeile = new TransformControls(kamera, renderer.domElement);
  pfeile.setMode('translate');
  pfeile.setSize(0.7);
  szene.add(pfeile.getHelper());
  pfeile.addEventListener('dragging-changed', (e) => (steuerung.enabled = !e.value));
  pfeile.addEventListener('objectChange', () => {
    quellen[gewaehlt].ort.copy(griff.position);
    quellen[gewaehlt].automatisch = false;
    ortGeaendert();
  });

  // ---------- Bedienelemente ----------
  raumRegler.addEventListener('input', () => {
    stelleRaumlicht();
    merke();
  });
  quellenWahl.addEventListener('change', () => {
    gewaehlt = Number(quellenWahl.value);
    zeigeWerte();
  });
  finde('neu').addEventListener('click', () => {
    if (quellen.length >= MAX_LAMPEN) return;
    // Neue Quelle wie die gewählte, ein Stück darüber
    const vorlage = quellen[gewaehlt];
    quellen.push({ ...vorlage, automatisch: false, ort: vorlage.ort.clone().add(new THREE.Vector3(0, 30, 0)) });
    gewaehlt = quellen.length - 1;
    quellenGeaendert();
  });
  finde('weg').addEventListener('click', () => {
    if (quellen.length < 2) return;
    quellen.splice(gewaehlt, 1);
    gewaehlt = 0;
    quellenGeaendert();
  });
  artWahl.addEventListener('change', () => {
    const { lumen, kelvin } = LEUCHTMITTEL[artWahl.value];
    Object.assign(quellen[gewaehlt], { art: artWahl.value, lumen, kelvin });
    quellenGeaendert();
  });
  kelvinRegler.addEventListener('input', () => {
    quellen[gewaehlt].kelvin = Number(kelvinRegler.value);
    helligkeitGeaendert();
  });
  lumenRegler.addEventListener('input', () => {
    quellen[gewaehlt].lumen = Number(lumenRegler.value);
    helligkeitGeaendert();
  });
  for (const [achse, feld] of Object.entries(ortFelder)) {
    feld.addEventListener('change', () => {
      const zahl = Number(feld.value) || 0;
      const { ort } = quellen[gewaehlt];
      // Druck-Achsen → Three.js: Z ist die Höhe, Y zeigt nach hinten
      if (achse === 'x') ort.x = zahl;
      if (achse === 'y') ort.z = -zahl;
      if (achse === 'z') ort.y = zahl;
      quellen[gewaehlt].automatisch = false;
      ortGeaendert();
    });
  }
  finde('vorschlag').addEventListener('click', () => {
    schlageVor();
    ortGeaendert();
  });
  griffAn.addEventListener('change', zeigeGriff);

  // ---------- Lichtquellen ----------
  /** Vorschlag für die gewählte Quelle holen. */
  function schlageVor() {
    const teile = sichtbareTeile();
    const ort = schlageLampenortVor(teile);
    quellen[gewaehlt].automatisch = true;
    if (ort) {
      quellen[gewaehlt].ort.copy(ort);
      hinweis.textContent = 'Vorschlag gesetzt. Schieb die Lampe mit den Pfeilen dorthin, wo die Fassung sitzt.';
      return;
    }
    // Nichts frei: Lampe über das Modell setzen, damit man sie sieht und verschieben kann
    const kiste = new THREE.Box3().setFromObject(modell);
    kiste.getCenter(quellen[gewaehlt].ort);
    quellen[gewaehlt].ort.y = kiste.max.y + 40;
    hinweis.textContent =
      'Im Inneren ist kein freier Platz. Ist das Teil massiv? Dann schalte im Panel „Druck“ den Vasenmodus ein und klick nochmal auf „Vorschlag“.';
  }

  /** Lichter in der Szene passend zur Liste "quellen" neu aufbauen. */
  function quellenGeaendert() {
    for (const { direkt, durch, birne } of lichter) {
      gruppe.remove(direkt, durch, birne);
      direkt.dispose(); // gibt auch die Shadow Map frei
      durch.dispose();
      birne.geometry.dispose();
      birne.material.dispose();
    }
    lichter.length = 0;

    for (const { art } of quellen) {
      const direkt = new THREE.PointLight();
      direkt.castShadow = true;
      direkt.shadow.mapSize.set(2048, 2048);
      direkt.shadow.radius = 5; // weiche Schattenränder
      direkt.shadow.camera.near = 1;
      const durch = new THREE.PointLight();
      const birne = new THREE.Mesh(
        new THREE.SphereGeometry(LEUCHTMITTEL[art].radius, 32, 16),
        new THREE.MeshBasicMaterial(),
      );
      gruppe.add(direkt, durch, birne);
      lichter.push({ direkt, durch, birne });
    }

    quellenWahl.replaceChildren(...quellen.map((_, i) => new Option(`Lampe ${i + 1}`, i)));
    zeigeWerte();
    ortGeaendert();
  }

  function ortGeaendert() {
    quellen.forEach(({ ort }, i) => {
      const { direkt, durch, birne } = lichter[i];
      for (const objekt of [direkt, durch, birne]) objekt.position.copy(ort);
      gemeinsam.lampenOrt.value[i].copy(ort);
    });
    if (!pfeile.dragging) griff.position.copy(quellen[gewaehlt].ort);
    zeigeOrt();
    helligkeitGeaendert();
    neuRechnen();
  }

  function helligkeitGeaendert() {
    // Wie eine Kamera passt sich die Ansicht etwas an: Eine Kerze ist dunkler als eine Birne,
    // aber nicht 80-mal so dunkel. Und kleine Lampen stehen in einem kleinen Raum.
    const summe = quellen.reduce((s, q) => s + q.lumen, 0);
    const anpassung = (summe / BEZUG) ** -0.6 * wandAbstand ** 2 * 4.5;

    const gesamt = new THREE.Color(0, 0, 0);
    quellen.forEach((quelle, i) => {
      const { direkt, durch, birne } = lichter[i];
      const farbe = lichtfarbe(quelle.kelvin);
      gesamt.r += farbe.r * quelle.lumen;
      gesamt.g += farbe.g * quelle.lumen;
      gesamt.b += farbe.b * quelle.lumen;
      const staerke = (quelle.lumen / BEZUG) * anpassung;
      direkt.color.copy(farbe);
      direkt.intensity = staerke;
      direkt.shadow.camera.far = wandAbstand * 20;
      // Anteil, der durchs Filament kommt (siehe neuRechnen)
      const anteil = quelle.durchgelassen || new THREE.Color(0, 0, 0);
      durch.color.copy(farbe).multiply(anteil);
      durch.intensity = staerke * 0.8;
      birne.material.color.copy(farbe).multiplyScalar(4);
      // Fürs Glühen: Das Licht verteilt sich in der Wand nach innen und außen (4 Pi = ganze Kugel)
      gemeinsam.lampenLicht.value[i].set(farbe.r, farbe.g, farbe.b).multiplyScalar(staerke / (4 * Math.PI));
    });
    streulicht.color.copy(gesamt).multiplyScalar(1 / summe);
    streulicht.intensity = 0.35 * (summe / BEZUG) ** 0.4;
    zeigeRegler();
    merke();
  }

  // ---------- Rechnen: Lichtwege durchs Filament ----------
  let auftrag = 0; // Nummer der neuesten Berechnung, ältere brechen dann ab
  let rechnenAb = null; // Zeitpunkt, ab dem gerechnet werden soll

  /** Etwas hat sich geändert (Lampe, Teile, Filament). Kurz warten, ob noch mehr kommt. */
  function neuRechnen() {
    renderer.shadowMap.needsUpdate = true;
    auftrag++;
    rechnenAb = performance.now() + 150;
    // Teile ohne Lichtweg würden falsch leuchten: Glühen aus, bis alles gerechnet ist
    if (modell && sichtbareTeile().some((teil) => !teil.geometry.attributes.lichtweg)) {
      gemeinsam.lampenAnzahl.value = 0;
    }
  }

  async function rechne() {
    rechnenAb = null;
    const meiner = auftrag;
    rechnet.hidden = false;
    const teile = sichtbareTeile();
    modell.updateMatrixWorld(true);
    for (const quelle of quellen) quelle.durchgelassen = durchgelassenesLicht(teile, quelle.ort);
    helligkeitGeaendert();
    const fertig = await berechneLichtwege(
      teile,
      quellen.map(({ ort, art }) => ({ ort: ort.clone(), radius: LEUCHTMITTEL[art].radius })),
      () => meiner !== auftrag || !aktiv,
    );
    if (!fertig) return; // eine neuere Berechnung übernimmt
    gemeinsam.lampenAnzahl.value = quellen.length;
    rechnet.hidden = true;
  }

  // ---------- Raumlicht ----------
  function stelleRaumlicht() {
    const anteil = aktiv ? Number(raumRegler.value) / 100 : 1; // 1 = Tag, 0 = Nacht
    tageslicht.forEach((licht, i) => (licht.intensity = grundwerte[i] * anteil));
    szene.background.copy(himmel).multiplyScalar(anteil);
    for (const teil of modell?.children ?? []) {
      const { spiegelung } = teil.material.userData;
      if (spiegelung !== undefined) teil.material.envMapIntensity = spiegelung * anteil;
    }
    finde('raum-wert').textContent = `${Math.round(anteil * 100)} %`;
    beiRaumlicht(Math.max(anteil, 0.45)); // Schnittflächen nie ganz dunkel
  }

  // ---------- Anzeige ----------
  function zeigeWerte() {
    quellenWahl.value = gewaehlt;
    artWahl.value = quellen[gewaehlt].art;
    griff.position.copy(quellen[gewaehlt].ort);
    finde('weg').disabled = quellen.length < 2;
    finde('neu').disabled = quellen.length >= MAX_LAMPEN;
    zeigeOrt();
    zeigeRegler();
    zeigeGriff();
  }
  function zeigeRegler() {
    const { kelvin, lumen } = quellen[gewaehlt];
    kelvinRegler.value = kelvin;
    lumenRegler.value = lumen;
    finde('kelvin-wert').textContent = `${kelvin} K`;
    finde('lumen-wert').textContent = `${lumen} lm`;
  }
  function zeigeOrt() {
    const { ort } = quellen[gewaehlt];
    ortFelder.x.value = Math.round(ort.x);
    ortFelder.y.value = Math.round(-ort.z) || 0; // "|| 0" macht aus -0 eine 0
    ortFelder.z.value = Math.round(ort.y);
  }
  function zeigeGriff() {
    if (aktiv && griffAn.checked) pfeile.attach(griff);
    else pfeile.detach();
  }

  // ---------- Merken pro Modell ----------
  function merke() {
    if (!aktiv) return;
    schreib(`licht-${modellName}`, {
      raumlicht: Number(raumRegler.value),
      quellen: quellen.map(({ art, kelvin, lumen, ort, automatisch }) => ({
        art,
        kelvin,
        lumen,
        automatisch,
        ort: ort.toArray(),
      })),
    });
  }

  function ladeGemerktes() {
    const gemerkt = lies(`licht-${modellName}`, null);
    const brauchbar = gemerkt?.quellen?.filter((q) => LEUCHTMITTEL[q.art] && q.ort?.length === 3);
    if (!brauchbar?.length) return false;
    raumRegler.value = gemerkt.raumlicht;
    quellen = brauchbar.slice(0, MAX_LAMPEN).map((q) => ({ ...q, ort: new THREE.Vector3(...q.ort) }));
    return true;
  }

  function sichtbareTeile() {
    return modell.children.filter((teil) => teil.visible);
  }

  /** Raum aufstellen und Lichtquellen laden oder vorschlagen. */
  function richteEin() {
    modell.updateMatrixWorld(true);
    wandAbstand = raum.passeAn(new THREE.Box3().setFromObject(modell));
    gewaehlt = 0;
    if (quellen.length === 0) {
      if (ladeGemerktes()) {
        hinweis.textContent = 'Lampe steht dort, wo du sie zuletzt hattest.';
      } else {
        const { lumen, kelvin } = LEUCHTMITTEL.e27;
        quellen = [{ art: 'e27', lumen, kelvin, ort: new THREE.Vector3() }];
        schlageVor();
      }
    }
    quellenGeaendert();
  }

  return {
    /** Nach jedem neuen Modell. "name" steht für die geladenen Dateien und dient zum Merken. */
    setzeModell(neuesModell, name) {
      modell = neuesModell;
      if (name !== modellName) quellen = []; // anderes Modell, andere Lampe
      modellName = name;
      for (const teil of modell.children) teil.castShadow = teil.receiveShadow = true;
      if (aktiv) richteEin();
    },
    setzeAktiv(an) {
      aktiv = an;
      panel.hidden = !an;
      raum.gruppe.visible = an;
      gruppe.visible = an;
      gemeinsam.lampenAnzahl.value = 0;
      beiSchalten(an);
      if (an) richteEin();
      stelleRaumlicht();
      zeigeGriff();
    },
    /** Teile wurden bewegt, ausgeblendet oder haben eine neue Form. */
    teileGeaendert() {
      if (aktiv) neuRechnen();
    },
    /** Ein Teil hat eine neue Form (Vasenmodus): Ein unveränderter Vorschlag wird neu gesucht. */
    formGeaendert() {
      if (!aktiv) return;
      const nummer = quellen.findIndex((quelle) => quelle.automatisch);
      if (nummer === -1) {
        neuRechnen();
        return;
      }
      gewaehlt = nummer;
      schlageVor();
      quellenGeaendert();
    },
    istAktiv: () => aktiv,
    /** Lichtquellen für die Bibliothek lesen und wieder einsetzen. */
    exportiere: () => lies(`licht-${modellName}`, null),
    uebernimm(daten) {
      if (!daten) return;
      schreib(`licht-${modellName}`, daten);
      quellen = []; // beim nächsten Einrichten kommen sie aus dem Speicher
      if (aktiv) richteEin();
    },
    /** Teile haben ein neues Material (Filament oder Ansicht gewechselt). */
    materialGeaendert() {
      stelleRaumlicht();
      if (aktiv) neuRechnen();
    },
    /** In jeder Animationsrunde. */
    aktualisiere() {
      if (aktiv && rechnenAb !== null && performance.now() > rechnenAb) rechne();
    },
    griffBelegt: () => pfeile.object !== undefined && pfeile.axis !== null,
  };
}

/**
 * Lichtfarbe, wie eine Kamera sie zeigt. Auge und Kamera gewöhnen sich an warmes Licht
 * ("Weißabgleich"): 3500 K wirkt hier neutral, darunter gelblich, darüber bläulich.
 */
function lichtfarbe(kelvin) {
  const farbe = rohfarbe(kelvin);
  const neutral = rohfarbe(3500);
  farbe.setRGB(farbe.r / neutral.r, farbe.g / neutral.g, farbe.b / neutral.b);
  return farbe.multiplyScalar(1 / Math.max(farbe.r, farbe.g, farbe.b));
}

/** Farbtemperatur in Kelvin → Farbe. Bekannte Näherungsformel von Tanner Helland. */
function rohfarbe(kelvin) {
  const t = kelvin / 100;
  const rot = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const gruen = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755;
  const blau = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  const grenze = (wert) => Math.min(Math.max(wert, 0), 255) / 255;
  return new THREE.Color().setRGB(grenze(rot), grenze(gruen), grenze(blau), THREE.SRGBColorSpace);
}
