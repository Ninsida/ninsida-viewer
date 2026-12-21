// zerlegen.js – Trennt Teile an der Schnittebene wirklich in zwei Stücke.
//
// Idee (CSG = mit Körpern rechnen): Ein riesiger Quader liegt mit einer Seite an der Ebene.
//   Stück A = Teil UND Quader   (was im Quader steckt)
//   Stück B = Teil MINUS Quader (der Rest)
// Die geladene Datei bleibt unverändert, die Stücke gibt es nur im Viewer.

import * as THREE from 'three';
import { Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg';

// Falls ein Versuch kein sauberes Ergebnis liefert: anderes Verfahren und die Ebene
// um wenige Tausendstel mm verschieben (hilft, wenn sie genau auf einer Fläche liegt).
const VERSUCHE = [
  { cdt: true, versatz: 0 },
  { cdt: true, versatz: 0.0017 },
  { cdt: false, versatz: 0 },
  { cdt: false, versatz: -0.0023 },
];

// Wie viel der Oberfläche fehlen darf (als Anteil). Bei sehr feinen Modellen dauert jeder
// Versuch Sekunden, dort reicht das erste brauchbare Ergebnis.
const SAUBER = 1e-4;
const BRAUCHBAR = 1e-3;
const VIELE_DREIECKE = 100000;

/**
 * Zerlegt alle sichtbaren Teile, durch die die Ebene geht.
 * Ergebnis: { teile, zerlegt, probleme } – "teile" ist die neue Liste für erstelleBaugruppe.
 */
export function zerlegeModell(modell, ebene) {
  const teile = [];
  const probleme = [];
  let zerlegt = 0;

  for (const mesh of modell.children) {
    const original = {
      ...mesh.userData.teil, // Name, Form, Filament, Vasenmodus
      farbe: mesh.userData.farbe,
      sichtbar: mesh.visible,
    };

    // Ebene in die Koordinaten des Teils umrechnen (es kann in der Explosionsansicht verschoben sein)
    const lokaleEbene = ebene.clone().applyMatrix4(mesh.matrixWorld.clone().invert());
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (!mesh.visible || !lokaleEbene.intersectsBox(mesh.geometry.boundingBox)) {
      teile.push(original);
      continue;
    }

    const ergebnis = schneide(mesh.geometry, lokaleEbene);
    if (!ergebnis) {
      teile.push(original);
      probleme.push(`„${mesh.name}“ ließ sich hier nicht sauber trennen (oft hat das Modell Löcher oder ineinander steckende Körper)`);
      continue;
    }

    zerlegt++;
    // Merken, in welche Richtung sich die Stücke trennen. Wird ein Stück noch einmal
    // zerlegt, kommt die neue Richtung dazu, so laufen am Ende alle auseinander.
    const bisher = original.schnittVektor || new THREE.Vector3();
    // Ein Stück einer Vasen-Hülle ist ein normales Teil: Den Schalter gibt es dafür nicht mehr
    const { vase, massiv, ...rest } = original;
    teile.push(
      {
        ...rest,
        name: `${mesh.name} A`,
        geometrie: ergebnis.a,
        schnittVektor: bisher.clone().add(lokaleEbene.normal),
      },
      {
        ...rest,
        name: `${mesh.name} B`,
        geometrie: ergebnis.b,
        farbe: undefined, // bekommt eine neue Farbe
        schnittVektor: bisher.clone().sub(lokaleEbene.normal),
      },
    );
  }
  return { teile, zerlegt, probleme };
}

/** Eine Geometrie an der Ebene trennen. Ergebnis { a, b } oder null, wenn es nicht klappt. */
function schneide(geometrie, ebene) {
  const vorher = pruefe(geometrie);
  const genug = vorher.dreiecke > VIELE_DREIECKE ? BRAUCHBAR : SAUBER;
  let reserve = null; // bestes brauchbares Ergebnis, falls kein Versuch ganz sauber ist

  for (const { cdt, versatz } of VERSUCHE) {
    try {
      const [a, b] = rechne(geometrie, ebene, cdt, versatz);
      const pa = pruefe(a);
      const pb = pruefe(b);
      // Leeres Stück: Die Ebene streift das Teil nur
      const winzig = Math.max(vorher.volumen * 1e-6, 1e-6);
      if (pa.volumen < winzig || pb.volumen < winzig) continue;

      // Zusammen muss wieder das alte Volumen herauskommen
      const volumenPasst = Math.abs(pa.volumen + pb.volumen - vorher.volumen) < vorher.volumen * 1e-3;
      // Und beide Stücke müssen geschlossen sein (nur prüfbar, wenn es das Original auch war)
      const luecke = vorher.luecke > SAUBER ? 0 : Math.max(pa.luecke, pb.luecke);
      if (!volumenPasst || luecke > BRAUCHBAR) continue;
      if (luecke <= genug) return { a, b };
      if (!reserve || luecke < reserve.luecke) reserve = { a, b, luecke };
    } catch (fehler) {
      console.warn('Zerlegen: Versuch fehlgeschlagen', fehler);
    }
  }
  return reserve;
}

function rechne(geometrie, ebene, cdt, versatz) {
  const rechner = new Evaluator();
  rechner.attributes = ['position', 'normal'];
  rechner.useGroups = false;
  rechner.useCDTClipping = cdt; // zwei Verfahren, wie Dreiecke an der Schnittlinie geteilt werden

  // Kopie, weil das Paket eigene Hilfsdaten an die Geometrie hängt
  const teil = new Brush(geometrie.clone());
  teil.updateMatrixWorld();

  // Quader: so groß, dass er die ganze Seite der Ebene abdeckt, in die "normal" zeigt
  const kugel = geometrie.boundingBox.getBoundingSphere(new THREE.Sphere());
  const groesse = kugel.radius * 4;
  const quader = new Brush(new THREE.BoxGeometry(groesse, groesse, groesse));
  quader.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ebene.normal);
  ebene.projectPoint(kugel.center, quader.position); // Mitte des Teils auf die Ebene gelotet ...
  quader.position.addScaledVector(ebene.normal, groesse / 2 + versatz); // ... und halbe Tiefe weiter
  quader.updateMatrixWorld();

  const ergebnis = rechner.evaluate(teil, quader, [INTERSECTION, SUBTRACTION], [new Brush(), new Brush()]);
  return ergebnis.map((stueck) => saubereKopie(stueck.geometry));
}

/** Nur die wirklich benutzten Dreiecke übernehmen, ohne Hilfsdaten des Pakets. */
function saubereKopie(geometrie) {
  const { index, drawRange } = geometrie;
  const ende = Math.min(index ? index.count : geometrie.attributes.position.count, drawRange.count);
  const kopie = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const quelle = geometrie.attributes[name].array;
    const ziel = new Float32Array(ende * 3);
    for (let i = 0; i < ende; i++) {
      const von = (index ? index.getX(i) : i) * 3;
      ziel[i * 3] = quelle[von];
      ziel[i * 3 + 1] = quelle[von + 1];
      ziel[i * 3 + 2] = quelle[von + 2];
    }
    kopie.setAttribute(name, new THREE.BufferAttribute(ziel, 3));
  }
  return kopie;
}

/**
 * Volumen berechnen und prüfen, ob die Oberfläche geschlossen ist.
 * Trick: Zählt man alle Flächen als Pfeile zusammen (Richtung = Normale, Länge = Größe),
 * kommt bei einem geschlossenen Körper genau 0 heraus. Fehlt eine Fläche, bleibt etwas übrig:
 * die "luecke", als Anteil der ganzen Oberfläche.
 */
function pruefe(geometrie) {
  const { position } = geometrie.attributes;
  const { index } = geometrie;
  const anzahl = index ? index.count : position.count;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const ursprung = new THREE.Vector3();
  if (anzahl > 0) ursprung.fromBufferAttribute(position, 0); // nah am Teil rechnen ist genauer
  const summe = new THREE.Vector3();
  let volumen = 0;
  let oberflaeche = 0;

  for (let i = 0; i < anzahl; i += 3) {
    a.fromBufferAttribute(position, index ? index.getX(i) : i).sub(ursprung);
    b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).sub(ursprung);
    c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).sub(ursprung);
    volumen += a.dot(b.clone().cross(c)) / 6; // Pyramide vom Ursprung zum Dreieck
    const pfeil = b.sub(a).cross(c.sub(a)).multiplyScalar(0.5);
    summe.add(pfeil);
    oberflaeche += pfeil.length();
  }
  return { volumen, dreiecke: anzahl / 3, luecke: oberflaeche > 0 ? summe.length() / oberflaeche : 0 };
}
