// speicher.js – Kleine Merkzettel im Browser (localStorage).
//
// Die Daten bleiben auf diesem Gerät in diesem Browser. Ab Phase 7 kommt eine Online-Datenbank dazu.

const VORSATZ = 'ninsida-';

/** Gemerkten Wert lesen. Gibt "ersatz" zurück, wenn nichts da ist oder der Speicher gesperrt ist. */
export function lies(name, ersatz) {
  try {
    const text = localStorage.getItem(VORSATZ + name);
    return text === null ? ersatz : JSON.parse(text); // JSON = Daten als Text
  } catch {
    return ersatz;
  }
}

/** Wert merken. Klappt es nicht (z. B. privates Fenster), läuft der Viewer einfach weiter. */
export function schreib(name, wert) {
  try {
    localStorage.setItem(VORSATZ + name, JSON.stringify(wert));
  } catch {
    // nichts zu tun
  }
}
