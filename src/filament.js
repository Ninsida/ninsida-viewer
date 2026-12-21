// filament.js – Filamentarten und deine Filamentliste.
//
// Ein Filament ist { name, art, farbe }, z. B. { name: 'Matt Orange', art: 'matt', farbe: '#ff7a1a' }.

import { lies, schreib } from './speicher.js';

// Wie jede Art aussieht. Die Werte sind nach Augenmaß gewählt, nicht gemessen:
//   rauheit    0 = spiegelglatt, 1 = ganz matt
//   metall     Anteil an metallischem Glanz (macht Silk seidig)
//   lack       durchsichtige Glanzschicht obendrauf
//   spiegelung wie stark sich die Umgebung spiegelt
//   dichte     wie schnell Licht im Material verschwindet (pro mm). Klein = lichtdurchlässig
export const ARTEN = {
  matt: { name: 'Matt', rauheit: 0.85, metall: 0, lack: 0, spiegelung: 0.1, dichte: 2.0 },
  silk: { name: 'Silk', rauheit: 0.33, metall: 0.45, lack: 0.3, spiegelung: 0.55, dichte: 3.5 },
  transluzent: { name: 'Transluzent', rauheit: 0.4, metall: 0, lack: 0.4, spiegelung: 0.22, dichte: 0.5 },
  petg: { name: 'PETG', rauheit: 0.25, metall: 0, lack: 0.8, spiegelung: 0.28, dichte: 0.9 },
};

// Startliste mit Beispielen. Eigene Rollen trägst du im Panel "Druck" ein.
const STARTLISTE = [
  { name: 'Matt Orange', art: 'matt', farbe: '#ff7a1a' },
  { name: 'Matt Weiß', art: 'matt', farbe: '#f2efe8' },
  { name: 'Silk Orange', art: 'silk', farbe: '#ff8a2a' },
  { name: 'Transluzent Orange', art: 'transluzent', farbe: '#ff8420' },
  { name: 'Transluzent Natur', art: 'transluzent', farbe: '#f3ecdc' },
  { name: 'PETG Weiß', art: 'petg', farbe: '#f4f4f2' },
];

export function ladeFilamente() {
  const liste = lies('filamente', STARTLISTE);
  // Nur brauchbare Einträge übernehmen, falls der Speicher einmal Unsinn enthält
  return Array.isArray(liste) ? liste.filter((f) => f && f.name && ARTEN[f.art] && f.farbe) : [...STARTLISTE];
}

export function merkeFilamente(liste) {
  schreib('filamente', liste);
}

/** Zwei Filamente gelten als gleich, wenn Name, Art und Farbe übereinstimmen. */
export function istGleich(a, b) {
  return Boolean(a && b) && a.name === b.name && a.art === b.art && a.farbe === b.farbe;
}

/** Aus den Angaben in einer Bambu-3MF ein Filament machen. */
export function ausBambu({ farbe, typ = '', profil = '' }) {
  const text = `${typ} ${profil}`.toLowerCase();
  let art = 'matt';
  if (text.includes('silk')) art = 'silk';
  else if (text.includes('transl') || text.includes('transparent') || text.includes('clear')) art = 'transluzent';
  else if (text.includes('petg')) art = 'petg';
  // "Bambu PLA Basic @BBL A2L 0.4 nozzle" → "Bambu PLA Basic"
  const name = profil.split('@')[0].trim() || typ || 'Filament';
  return { name, art, farbe: farbe.slice(0, 7).toLowerCase() };
}

/**
 * Wie schnell Licht in diesem Filament verschwindet (pro mm).
 * Dunkle Farben schlucken viel mehr Licht als helle.
 */
export function lichtDichte({ art, farbe }) {
  const zahl = parseInt(farbe.slice(1), 16);
  const hellster = Math.max((zahl >> 16) & 255, (zahl >> 8) & 255, zahl & 255) / 255;
  return ARTEN[art].dichte * (1 + 6 * (1 - hellster));
}
