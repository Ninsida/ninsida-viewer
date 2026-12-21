// explosion.js – Zieht die Teile einer Baugruppe auseinander.
//
// Jedes Teil bekommt einen Vektor (Pfeil): seinen Weg bei 100 %.
// Der Regler bestimmt, wie viel davon gerade gefahren ist. Bei 0 % ist alles zusammengebaut.

import * as THREE from 'three';

// Feste Richtungen für einzelne Teile, aus Sicht von vorne auf das Druckbett
const RICHTUNGEN = {
  rechts: new THREE.Vector3(1, 0, 0),
  links: new THREE.Vector3(-1, 0, 0),
  oben: new THREE.Vector3(0, 1, 0),
  unten: new THREE.Vector3(0, -1, 0),
  vorne: new THREE.Vector3(0, 0, 1),
  hinten: new THREE.Vector3(0, 0, -1),
};

// Druck-Achsen → Achsen in Three.js (dort ist y oben)
const ACHSEN = { x: 'x', y: 'z', z: 'y' };

const DAUER = 1200; // Millisekunden für einmal auseinanderfahren

/**
 * Baut das Explosions-Werkzeug. "beiBewegung" wird aufgerufen, wenn sich Teile verschoben haben.
 */
export function erstelleExplosion({ panel, beiBewegung }) {
  const artWahl = panel.querySelector('#explosion-art');
  const regler = panel.querySelector('#explosion-regler');
  const anzeige = panel.querySelector('#explosion-wert');
  const abspielen = panel.querySelector('#explosion-abspielen');
  const teilWahl = panel.querySelector('#explosion-teil');
  const richtungWahl = panel.querySelector('#explosion-richtung');
  const wegFeld = panel.querySelector('#explosion-weg');

  let teile = [];
  let anteil = 0; // 0 = zusammen, 1 = ganz auseinander
  let animation = null; // { von, nach, start } solange etwas fährt
  let aenderung = 0; // zählt mit, wenn sich Art oder Richtung ändern
  const wege = new Map(); // Teil → Vektor bei 100 %
  const eigene = new Map(); // Teil → { richtung, weg } aus "Einzelnes Teil anpassen"

  // --- Bedienelemente ---
  regler.addEventListener('input', () => {
    animation = null; // von Hand geht vor
    setzeAnteil(Number(regler.value) / 100);
  });
  artWahl.addEventListener('change', neuBerechnen);
  abspielen.addEventListener('click', () => fahreNach(anteil < 0.5 ? 1 : 0));
  teilWahl.addEventListener('change', zeigeTeilWerte);
  richtungWahl.addEventListener('change', () => {
    const teil = teile[teilWahl.value];
    if (richtungWahl.value === 'auto') {
      eigene.delete(teil);
    } else {
      // Beim Umschalten die bisherige Weglänge behalten (mindestens 20 mm, damit man etwas sieht)
      const weg = eigene.get(teil)?.weg ?? Math.max(20, Math.round(wege.get(teil).length()));
      eigene.set(teil, { richtung: richtungWahl.value, weg });
    }
    neuBerechnen();
  });
  wegFeld.addEventListener('input', () => {
    const einstellung = eigene.get(teile[teilWahl.value]);
    if (!einstellung) return;
    einstellung.weg = Math.max(0, Number(wegFeld.value) || 0);
    neuBerechnen();
  });

  // --- Rechnen ---
  function neuBerechnen() {
    aenderung++;
    wege.clear();
    if (teile.length > 0) {
      if (artWahl.value === 'strahlen') berechneStrahlen();
      else if (artWahl.value === 'schnitt') berechneSchnitt();
      else berechneAchse(ACHSEN[artWahl.value]);

      // Eigene Einstellungen ersetzen den automatischen Weg
      for (const [teil, { richtung, weg }] of eigene) {
        wege.set(teil, RICHTUNGEN[richtung].clone().multiplyScalar(weg));
      }
      hebeUeberBett();
    }
    zeigeTeilWerte();
    setzeAnteil(anteil);
  }

  /** Strahlenförmig: Jedes Teil entfernt sich vom gemeinsamen Mittelpunkt. */
  function berechneStrahlen() {
    const mitte = gesamtKiste().getCenter(new THREE.Vector3());
    for (const teil of teile) {
      // Pfeil vom Mittelpunkt des Modells zum Mittelpunkt des Teils
      wege.set(teil, kisteVon(teil).getCenter(new THREE.Vector3()).sub(mitte));
    }
  }

  /** Senkrecht zum Schnitt: für Teile, die im Viewer zerlegt wurden (siehe zerlegen.js). */
  function berechneSchnitt() {
    const groesse = gesamtKiste().getSize(new THREE.Vector3()).length();
    for (const teil of teile) {
      const vektor = teil.userData.schnittVektor;
      wege.set(teil, vektor ? vektor.clone().multiplyScalar(groesse * 0.25) : new THREE.Vector3());
    }
  }

  /**
   * Entlang einer Achse: Teile der Reihe nach stapeln, bis keines mehr im anderen steckt.
   * Teile, die nebeneinander liegen und sich nicht im Weg sind, bleiben auf gleicher Höhe.
   */
  function berechneAchse(achse) {
    const quer = ['x', 'y', 'z'].filter((a) => a !== achse);
    const gesamt = gesamtKiste();
    const luecke = gesamt.getSize(new THREE.Vector3()).length() * 0.08;

    // Von unten nach oben (bzw. links nach rechts) sortieren, nach dem Mittelpunkt
    const sortiert = teile
      .map((teil) => ({ teil, kiste: kisteVon(teil), schub: 0 }))
      .sort((a, b) => a.kiste.min[achse] + a.kiste.max[achse] - b.kiste.min[achse] - b.kiste.max[achse]);

    sortiert.forEach((eintrag, i) => {
      for (const frueher of sortiert.slice(0, i)) {
        const imWeg = quer.every(
          (a) =>
            eintrag.kiste.min[a] < frueher.kiste.max[a] - 0.01 &&
            eintrag.kiste.max[a] > frueher.kiste.min[a] + 0.01,
        );
        if (!imWeg) continue;
        const noetig = frueher.kiste.max[achse] + frueher.schub + luecke - eintrag.kiste.min[achse];
        eintrag.schub = Math.max(eintrag.schub, noetig);
      }
    });

    // Waagerecht soll das Ganze mittig bleiben, in der Höhe bleibt das unterste Teil stehen
    let ausgleich = 0;
    if (achse !== 'y') {
      const min = Math.min(...sortiert.map((e) => e.kiste.min[achse] + e.schub));
      const max = Math.max(...sortiert.map((e) => e.kiste.max[achse] + e.schub));
      ausgleich = (min + max - gesamt.min[achse] - gesamt.max[achse]) / 2;
    }
    for (const { teil, schub } of sortiert) {
      const weg = new THREE.Vector3();
      weg[achse] = schub - ausgleich;
      wege.set(teil, weg);
    }
  }

  /** Würde ein Teil durchs Druckbett fahren, wandert alles gemeinsam ein Stück höher. */
  function hebeUeberBett() {
    const boden = gesamtKiste().min.y;
    const tiefster = Math.min(...teile.map((teil) => kisteVon(teil).min.y + wege.get(teil).y));
    if (tiefster < boden) {
      for (const weg of wege.values()) weg.y += boden - tiefster;
    }
  }

  function kisteVon(teil) {
    if (!teil.geometry.boundingBox) teil.geometry.computeBoundingBox();
    return teil.geometry.boundingBox;
  }

  function gesamtKiste() {
    const kiste = new THREE.Box3();
    for (const teil of teile) kiste.union(kisteVon(teil));
    return kiste;
  }

  // --- Bewegen ---
  function setzeAnteil(neu) {
    anteil = neu;
    regler.value = Math.round(anteil * 100);
    anzeige.textContent = `${Math.round(anteil * 100)} %`;
    abspielen.textContent = (animation ? animation.nach : anteil) < 0.5 ? 'Auseinander' : 'Zusammen';
    for (const teil of teile) {
      teil.position.copy(wege.get(teil)).multiplyScalar(anteil);
      teil.updateMatrixWorld();
    }
    // Der "Stand" ist gleich, solange nichts bewegt wurde. Messungen gelten nur für ihren Stand.
    beiBewegung(anteil === 0 ? 'zusammen' : `${anteil}/${aenderung}`);
  }

  function fahreNach(ziel) {
    if (teile.length < 2) return;
    animation = { von: anteil, nach: ziel, start: performance.now() };
  }

  /** Richtung und Weg des gewählten Teils in die Felder schreiben. */
  function zeigeTeilWerte() {
    const teil = teile[teilWahl.value];
    if (!teil) return;
    const einstellung = eigene.get(teil);
    richtungWahl.value = einstellung ? einstellung.richtung : 'auto';
    wegFeld.disabled = !einstellung; // bei "Automatisch" nur anzeigen
    // Nicht überschreiben, während gerade getippt wird
    if (document.activeElement !== wegFeld) {
      wegFeld.value = Math.round(einstellung ? einstellung.weg : wege.get(teil).length());
    }
  }

  return {
    /** Nach dem Laden eines neuen Modells aufrufen. */
    setzeModell(modell) {
      teile = [...modell.children];
      eigene.clear();
      wege.clear(); // Wege des vorigen Modells vergessen
      animation = null;
      anteil = 0;

      // Ohne mehrere Teile gibt es nichts auseinanderzuziehen: Hinweis statt Regler
      panel.classList.toggle('nur-ein-teil', teile.length < 2);

      teilWahl.replaceChildren(...teile.map((teil, i) => new Option(teil.name || `Teil ${i + 1}`, i)));

      // "Senkrecht zum Schnitt" gibt es nur für zerlegte Teile, dort ist es die beste Wahl
      const zerlegt = teile.some((teil) => teil.userData.schnittVektor);
      const schnittArt = artWahl.querySelector('[value="schnitt"]');
      schnittArt.hidden = !zerlegt;
      schnittArt.disabled = !zerlegt; // Safari zeigt versteckte Einträge trotzdem an
      if (zerlegt) {
        artWahl.value = 'schnitt';
      } else {
        // Stecken Teile ineinander, haben sie fast denselben Mittelpunkt.
        // Dann bewegt "strahlenförmig" kaum etwas, und die Höhe ist die bessere Wahl.
        artWahl.value = 'strahlen';
        if (teile.length > 1) {
          berechneStrahlen();
          const laengster = Math.max(...[...wege.values()].map((weg) => weg.length()));
          const groesse = gesamtKiste().getSize(new THREE.Vector3()).length();
          if (laengster < groesse * 0.1) artWahl.value = 'z';
        }
      }
      neuBerechnen();
    },
    setzeAktiv(an) {
      panel.hidden = !an;
      if (!an) {
        // Werkzeug zu = Modell wieder zusammengebaut
        animation = null;
        setzeAnteil(0);
      }
    },
    fahreNach,
    /** Einstellungen für die Bibliothek lesen und wieder einsetzen. */
    exportiere: () => ({
      art: artWahl.value,
      eigene: [...eigene].map(([teil, einstellung]) => ({ nummer: teile.indexOf(teil), ...einstellung })),
    }),
    uebernimm({ art, eigene: liste = [] } = {}) {
      if (['strahlen', 'x', 'y', 'z'].includes(art)) artWahl.value = art;
      eigene.clear();
      for (const { nummer, richtung, weg } of liste) {
        if (teile[nummer] && RICHTUNGEN[richtung]) eigene.set(teile[nummer], { richtung, weg: Number(weg) || 0 });
      }
      neuBerechnen();
    },
    /** In jeder Animationsrunde: Teile ein Stück weiterbewegen. */
    aktualisiere() {
      if (!animation) return;
      const { von, nach, start } = animation;
      const t = Math.min((performance.now() - start) / DAUER, 1); // 0 = Anfang, 1 = fertig
      const sanft = t * t * (3 - 2 * t); // langsam anfahren und sanft abbremsen
      if (t === 1) animation = null;
      setzeAnteil(von + (nach - von) * sanft);
    },
  };
}
