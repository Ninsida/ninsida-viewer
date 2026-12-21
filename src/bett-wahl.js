// bett-wahl.js – Entscheidet, welches Druckbett angezeigt wird.
//
// Regeln:
//   1. Wählst du von Hand, gilt das und wird im Browser gemerkt (localStorage).
//   2. Lädst du eine Bambu-3MF, wird das Bett ihres Druckers eingestellt.
//   3. Lädst du danach STLs, kommt deine gemerkte Wahl zurück.
//   4. Hast du "Aus" gewählt, bleibt das Bett immer aus.

import { BETTEN } from './druckbett.js';

const SPEICHER_NAME = 'ninsida-druckbett';

/**
 * Verbindet die Auswahlliste mit dem Druckbett.
 */
export function erstelleBettWahl(auswahl, druckbett) {
  let gemerkt = leseGemerkteWahl();

  function zeige(schluessel) {
    auswahl.value = schluessel;
    druckbett.wechsle(schluessel);
  }

  // Regel 1: von Hand gewählt → anzeigen und merken
  auswahl.addEventListener('change', () => {
    gemerkt = auswahl.value;
    druckbett.wechsle(gemerkt);
    merkeWahl(gemerkt);
  });

  zeige(gemerkt);

  return {
    /**
     * Nach dem Laden aufrufen. "drucker" ist der Name aus der 3MF oder null.
     * Gibt einen Hinweistext für die Statuszeile zurück (oder null).
     */
    passeAn(drucker) {
      if (gemerkt === 'aus') return null; // Regel 4

      const passend = Object.keys(BETTEN).find((schluessel) => BETTEN[schluessel].bambuName === drucker);
      zeige(passend || gemerkt); // Regel 2, sonst Regel 3

      if (!drucker) return null;
      if (passend) return `Bett: ${BETTEN[passend].name} (aus der 3MF)`;
      return `Datei ist für ${drucker}, Bett bleibt ${BETTEN[gemerkt].name}`;
    },
  };
}

// localStorage kann gesperrt sein (z. B. privates Fenster). Dann läuft der Viewer ohne Merken weiter.
function leseGemerkteWahl() {
  try {
    const wahl = localStorage.getItem(SPEICHER_NAME);
    if (wahl === 'aus' || Object.hasOwn(BETTEN, wahl)) return wahl;
  } catch {
    // nichts zu tun
  }
  return 'a1mini';
}

function merkeWahl(schluessel) {
  try {
    localStorage.setItem(SPEICHER_NAME, schluessel);
  } catch {
    // nichts zu tun
  }
}
