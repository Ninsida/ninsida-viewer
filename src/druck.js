// druck.js – Panel "Druck": Ansicht, Filament und Vasenmodus.

import { macheVase } from './vasenmodus.js';
import { ARTEN, ladeFilamente, merkeFilamente, istGleich } from './filament.js';
import { baueModellMaterial, baueDruckMaterial, gemeinsam } from './druck-material.js';

// Startwerte in mm: Wand wie beim LUMO-Schirm, Boden = 3 Schichten zu 0,2 mm (Bambu-Standard)
const WAND = 0.8;
const BODEN = 0.6;

/**
 * Baut das Panel.
 *   tauscheGeometrie(nummer, geometrie)  setzt eine neue Form für ein Teil ein
 *   beiMaterial()                        wird aufgerufen, wenn sich Farben geändert haben
 */
export function erstelleDruck({ panel, tauscheGeometrie, beiMaterial }) {
  const finde = (name) => panel.querySelector(`#druck-${name}`);
  const ansichtWahl = finde('ansicht');
  const schichtWahl = finde('schicht');
  const teilWahl = finde('teil');
  const filamentWahl = finde('filament');
  const vaseAn = finde('vase');
  const kopfAn = finde('kopfueber');
  const wandFeld = finde('wand');
  const bodenFeld = finde('boden');
  const hinweis = finde('hinweis');
  const filamentListe = finde('filamentliste');

  const filamente = ladeFilamente();
  let modell = null;
  let erzwungen = false; // Beim Lampenlicht immer "Gedruckt" zeigen

  // Die Teile-Liste aus main.js. Hier gemerkt wird pro Teil:
  //   filament = { name, art, farbe }
  //   vase = { wand, boden, kopfueber } wenn eingeschaltet, massiv = die ursprüngliche Form
  let teile = [];

  // ---------- Ansicht ----------
  ansichtWahl.addEventListener('change', faerbe);
  schichtWahl.addEventListener('change', () => {
    gemeinsam.schichthoehe.value = Number(schichtWahl.value);
  });

  /** Allen Teilen das passende Material geben: Teilefarbe oder echtes Filament. */
  function faerbe() {
    const gedruckt = erzwungen || ansichtWahl.value === 'gedruckt';
    for (const mesh of modell.children) {
      const alt = mesh.material;
      mesh.material = gedruckt
        ? baueDruckMaterial(mesh.userData.teil.filament)
        : baueModellMaterial(mesh.userData.farbe);
      mesh.material.clippingPlanes = alt.clippingPlanes; // ein laufender Schnitt bleibt
      alt.dispose();
    }
    beiMaterial();
  }

  // ---------- Filament ----------
  filamentWahl.addEventListener('change', () => {
    const neu = filamente[filamentWahl.value];
    if (!neu) return;
    teile[teilWahl.value].filament = neu;
    zeigeGedruckt();
  });
  finde('fuer-alle').addEventListener('click', () => {
    const { filament } = teile[teilWahl.value];
    for (const teil of teile) teil.filament = filament;
    zeigeGedruckt();
  });

  /** Wer ein Filament wählt, will es auch sehen. */
  function zeigeGedruckt() {
    ansichtWahl.value = 'gedruckt';
    faerbe();
    zeigeWerte();
  }

  finde('neu-art').append(...Object.entries(ARTEN).map(([wert, { name }]) => new Option(name, wert)));
  finde('neu').addEventListener('submit', (ereignis) => {
    ereignis.preventDefault(); // Seite nicht neu laden, wie es Formulare sonst tun
    const art = finde('neu-art').value;
    const name = finde('neu-name').value.trim() || ARTEN[art].name;
    filamente.push({ name, art, farbe: finde('neu-farbe').value });
    finde('neu-name').value = '';
    listeGeaendert();
  });

  function listeGeaendert() {
    merkeFilamente(filamente);
    zeigeListe();
    zeigeWerte();
  }

  /** Deine Filamentliste mit Farbpunkt und Löschen-Knopf. */
  function zeigeListe() {
    filamentListe.replaceChildren(
      ...filamente.map((filament, nummer) => {
        const zeile = document.createElement('div');
        zeile.className = 'teil-zeile';
        const punkt = document.createElement('span');
        punkt.className = 'farbpunkt';
        punkt.style.background = filament.farbe;
        const name = document.createElement('span');
        name.className = 'filament-name';
        name.textContent = `${filament.name} (${ARTEN[filament.art].name})`;
        const weg = document.createElement('button');
        weg.type = 'button';
        weg.textContent = '×';
        weg.title = `${filament.name} aus der Liste löschen`;
        weg.addEventListener('click', () => {
          filamente.splice(nummer, 1); // Teile, die es benutzen, behalten es
          listeGeaendert();
        });
        zeile.append(punkt, name, weg);
        return zeile;
      }),
    );
  }

  // ---------- Vasenmodus ----------
  teilWahl.addEventListener('change', zeigeWerte);
  // "change" kommt erst nach dem Tippen (Enter oder Feld verlassen), nicht bei jeder Ziffer
  for (const feld of [vaseAn, kopfAn, wandFeld, bodenFeld]) feld.addEventListener('change', wendeVaseAn);

  function wendeVaseAn() {
    const nummer = Number(teilWahl.value);
    const wand = liesFeld(wandFeld, WAND);
    const boden = liesFeld(bodenFeld, BODEN);
    const kopfueber = kopfAn.checked;
    const grund = setzeVase(nummer, vaseAn.checked ? { wand, boden, kopfueber } : null);
    if (grund) {
      vaseAn.checked = Boolean(teile[nummer].vase);
      hinweis.textContent = grund;
      return;
    }
    zeigeWerte();
  }

  /** Vasenmodus eines Teils setzen, null = aus. Gibt einen Grund zurück, wenn es nicht geht. */
  function setzeVase(nummer, vase) {
    const teil = teile[nummer];
    const massiv = teil.massiv || teil.geometrie;
    if (vase) {
      const { geometrie, grund } = macheVase(massiv, vase.wand, vase.boden, vase.kopfueber);
      if (grund) return grund;
      teil.massiv = massiv;
      teil.vase = vase;
      teil.geometrie = geometrie;
      tauscheGeometrie(nummer, geometrie);
    } else if (teil.massiv) {
      // Aus: wieder die ursprüngliche Form
      teil.geometrie = massiv;
      delete teil.massiv;
      delete teil.vase;
      tauscheGeometrie(nummer, massiv);
    }
    return null;
  }

  /** Zahl aus einem Feld lesen und in dessen erlaubte Grenzen bringen. */
  function liesFeld(feld, ersatz) {
    const zahl = Number(feld.value) || ersatz;
    const begrenzt = Math.min(Math.max(zahl, Number(feld.min)), Number(feld.max));
    feld.value = begrenzt;
    return begrenzt;
  }

  // ---------- Anzeige ----------
  /** Felder auf die Einstellungen des gewählten Teils setzen. */
  function zeigeWerte() {
    const { vase, filament } = teile[teilWahl.value];

    filamentWahl.replaceChildren(...filamente.map((f, i) => new Option(f.name, i)));
    const nummer = filamente.findIndex((f) => istGleich(f, filament));
    if (nummer === -1) {
      // Kommt aus der 3MF oder wurde aus der Liste gelöscht
      filamentWahl.prepend(new Option(`${filament.name} (${filament.farbe})`, 'anderes'));
      filamentWahl.selectedIndex = 0;
    } else {
      filamentWahl.selectedIndex = nummer;
    }

    vaseAn.checked = Boolean(vase);
    if (vase) {
      wandFeld.value = vase.wand;
      bodenFeld.value = vase.boden;
      kopfAn.checked = vase.kopfueber;
    }
    hinweis.textContent = vase
      ? 'Stell in Bambu Studio dieselbe Linienbreite für die Außenwand ein, sonst wird die Wand dünner.'
      : 'Vasenmodus: für massive Teile, die du in Bambu Studio im Vasenmodus druckst.';
  }

  zeigeListe();
  gemeinsam.schichthoehe.value = Number(schichtWahl.value);

  return {
    /** Nach jedem neuen Modell aufrufen, mit der Teile-Liste, aus der es gebaut ist. */
    setzeModell(neuesModell, neueTeile) {
      const bisher = teilWahl.selectedIndex;
      modell = neuesModell;
      teile = neueTeile;
      // Teile ohne Angabe bekommen das erste Filament der Liste
      for (const teil of teile) {
        teil.filament ||= filamente[0] || { name: 'Matt Orange', art: 'matt', farbe: '#ff7a1a' };
      }
      teilWahl.replaceChildren(...teile.map((teil, i) => new Option(teil.name || `Teil ${i + 1}`, i)));
      teilWahl.selectedIndex = bisher >= 0 && bisher < teile.length ? bisher : 0;
      zeigeWerte();
      faerbe();
    },
    /** Ansicht für die Bibliothek lesen. Filament und Vasenmodus stehen in der Teile-Liste. */
    exportiere: () => ({ ansicht: ansichtWahl.value, schicht: schichtWahl.value }),
    /** Gespeicherte Einstellungen einsetzen. "liste" = [{ filament, vase }] in der Reihenfolge der Teile. */
    uebernimm({ ansicht, schicht, liste = [] }) {
      if (ansicht) ansichtWahl.value = ansicht;
      if (schicht) schichtWahl.value = schicht;
      gemeinsam.schichthoehe.value = Number(schichtWahl.value);
      teile.forEach((teil, nummer) => {
        const { filament, vase } = liste[nummer] ?? {};
        if (ARTEN[filament?.art] && /^#[0-9a-f]{6}$/i.test(filament.farbe)) teil.filament = filament;
        if (vase?.wand > 0 && vase?.boden > 0) setzeVase(nummer, vase);
      });
      faerbe();
      zeigeWerte();
    },
    setzeAktiv(an) {
      panel.hidden = !an; // die Einstellungen selbst bleiben bestehen
    },
    /** Beim Lampenlicht: "Gedruckt" zeigen, auch wenn "Modell" gewählt ist. */
    erzwingeGedruckt(an) {
      if (erzwungen === an) return;
      erzwungen = an;
      faerbe();
    },
  };
}
