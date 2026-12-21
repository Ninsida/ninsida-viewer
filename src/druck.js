// druck.js – Panel "Druck": Einstellungen, wie ein Teil gedruckt wird.
// Bisher: Vasenmodus. In Phase 5 kommen Filament und Schichthöhe dazu.

import { macheVase } from './vasenmodus.js';

// Startwerte in mm: Wand wie beim LUMO-Schirm, Boden = 3 Schichten zu 0,2 mm (Bambu-Standard)
const WAND = 0.8;
const BODEN = 0.6;

/**
 * Baut das Panel. "tauscheGeometrie(nummer, geometrie)" setzt eine neue Form für ein Teil ein.
 */
export function erstelleDruck({ panel, tauscheGeometrie }) {
  const teilWahl = panel.querySelector('#druck-teil');
  const vaseAn = panel.querySelector('#druck-vase');
  const wandFeld = panel.querySelector('#druck-wand');
  const bodenFeld = panel.querySelector('#druck-boden');
  const hinweis = panel.querySelector('#druck-hinweis');

  // Die Teile-Liste aus main.js. Hier gemerkt wird pro Teil:
  //   vase = { wand, boden } wenn eingeschaltet, massiv = die ursprüngliche Form
  let teile = [];

  teilWahl.addEventListener('change', zeigeWerte);
  vaseAn.addEventListener('change', wendeAn);
  // "change" kommt erst nach dem Tippen (Enter oder Feld verlassen), nicht bei jeder Ziffer
  wandFeld.addEventListener('change', wendeAn);
  bodenFeld.addEventListener('change', wendeAn);

  function wendeAn() {
    const nummer = Number(teilWahl.value);
    const teil = teile[nummer];
    const wand = liesFeld(wandFeld, WAND);
    const boden = liesFeld(bodenFeld, BODEN);
    const massiv = teil.massiv || teil.geometrie;

    if (vaseAn.checked) {
      const { geometrie, grund } = macheVase(massiv, wand, boden);
      if (grund) {
        vaseAn.checked = false;
        hinweis.textContent = grund;
        return;
      }
      teil.massiv = massiv;
      teil.vase = { wand, boden };
      teil.geometrie = geometrie;
      tauscheGeometrie(nummer, geometrie);
    } else if (teil.massiv) {
      // Aus: wieder die ursprüngliche Form
      teil.geometrie = massiv;
      delete teil.massiv;
      delete teil.vase;
      tauscheGeometrie(nummer, massiv);
    }
    zeigeWerte();
  }

  /** Zahl aus einem Feld lesen und in dessen erlaubte Grenzen bringen. */
  function liesFeld(feld, ersatz) {
    const zahl = Number(feld.value) || ersatz;
    const begrenzt = Math.min(Math.max(zahl, Number(feld.min)), Number(feld.max));
    feld.value = begrenzt;
    return begrenzt;
  }

  function zeigeWerte() {
    const { vase } = teile[teilWahl.value];
    vaseAn.checked = Boolean(vase);
    if (vase) {
      wandFeld.value = vase.wand;
      bodenFeld.value = vase.boden;
    }
    hinweis.textContent = vase
      ? 'Stell in Bambu Studio dieselbe Linienbreite für die Außenwand ein, sonst wird die Wand dünner.'
      : 'Für massive Teile, die du in Bambu Studio im Vasenmodus druckst.';
  }

  return {
    /** Nach jedem neuen Modell aufrufen, mit der Teile-Liste, aus der es gebaut ist. */
    setzeTeile(neueTeile) {
      const bisher = teilWahl.selectedIndex;
      teile = neueTeile;
      teilWahl.replaceChildren(...teile.map((teil, i) => new Option(teil.name || `Teil ${i + 1}`, i)));
      teilWahl.selectedIndex = bisher >= 0 && bisher < teile.length ? bisher : 0;
      zeigeWerte();
    },
    setzeAktiv(an) {
      panel.hidden = !an; // die Einstellungen selbst bleiben bestehen
    },
  };
}
