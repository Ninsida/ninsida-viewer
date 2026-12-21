// online.js – Spricht mit Supabase: Login, Modelle speichern, laden und löschen.
// Hier steht keine Oberfläche, die ist in bibliothek.js.

import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-daten.js';

const ORDNER = 'modelle'; // Name des Dateispeichers ("Bucket") und der Tabelle
export const MAX_BYTES = 50 * 1024 * 1024; // Grenze pro Datei im kostenlosen Plan

export const istEingerichtet = Boolean(SUPABASE_URL && SUPABASE_KEY);
const supabase = istEingerichtet ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

/** Supabase meldet Fehler im Ergebnis. Hier wird daraus ein echter Fehler, den try/catch fängt. */
function pruefe({ data, error }) {
  if (error) throw error;
  return data;
}

// ---------- Login ----------
export async function meldeAn(email, passwort) {
  pruefe(await supabase.auth.signInWithPassword({ email, password: passwort }));
}

export async function meldeAb() {
  pruefe(await supabase.auth.signOut({ scope: 'local' })); // nur auf diesem Gerät
}

/** Ruft fn(nutzer oder null) sofort und bei jeder Änderung auf. Der Login bleibt im Browser gemerkt. */
export function beiLogin(fn) {
  // Nicht direkt im Rückruf weitere Supabase-Aufrufe starten, das kann hängen → setTimeout
  supabase.auth.onAuthStateChange((_, sitzung) => setTimeout(() => fn(sitzung?.user ?? null)));
}

// ---------- Modelle ----------
/** Übersicht, neueste zuerst. */
export async function holeListe() {
  return pruefe(
    await supabase.from(ORDNER).select('id, name, typ, dateien, notizen, vorschaubild, geaendert').order('geaendert', { ascending: false }),
  );
}

export async function holeModell(id) {
  return pruefe(await supabase.from(ORDNER).select('*').eq('id', id).single());
}

/** Neues Modell anlegen: erst die Dateien hochladen, dann die Zeile in der Tabelle. */
export async function legeAn(angaben, dateien, melde) {
  const { user } = pruefe(await supabase.auth.getUser());
  const id = crypto.randomUUID();
  const hochgeladen = [];
  try {
    for (const [i, datei] of dateien.entries()) {
      melde(`Lade hoch: ${datei.name} (${i + 1} von ${dateien.length}) …`);
      const { inhalt, gepackt } = await packe(datei);
      if (inhalt.size > MAX_BYTES) {
        throw new Error(`„${datei.name}“ ist mit ${Math.round(inhalt.size / 1048576)} MB zu groß. Erlaubt sind 50 MB.`);
      }
      // Einfacher Name im Speicher (Umlaute sind dort nicht erlaubt), der echte Name steht in der Tabelle
      const endung = datei.name.split('.').pop().toLowerCase();
      const pfad = `${user.id}/${id}/${i}.${endung}${gepackt ? '.gz' : ''}`;
      pruefe(await supabase.storage.from(ORDNER).upload(pfad, inhalt, { contentType: 'application/octet-stream' }));
      hochgeladen.push({ name: datei.name, pfad, groesse: inhalt.size, gepackt });
    }
    melde('Speichere Einstellungen …');
    pruefe(await supabase.from(ORDNER).insert({ id, ...angaben, dateien: hochgeladen }));
    return id;
  } catch (fehler) {
    // Nichts Halbes liegen lassen
    if (hochgeladen.length > 0) await supabase.storage.from(ORDNER).remove(hochgeladen.map((d) => d.pfad));
    throw fehler;
  }
}

/** Einstellungen eines gespeicherten Modells ändern. Die Dateien bleiben, wie sie sind. */
export async function aendere(id, angaben) {
  const zeilen = pruefe(
    await supabase.from(ORDNER).update({ ...angaben, geaendert: new Date().toISOString() }).eq('id', id).select('id'),
  );
  if (zeilen.length === 0) throw new Error('Das Modell gibt es online nicht mehr.');
}

/** Dateien eines Modells herunterladen und wieder auspacken. */
export async function holeDateien(liste, melde) {
  const dateien = [];
  for (const [i, { name, pfad, gepackt }] of liste.entries()) {
    melde(`Lade herunter: ${name} (${i + 1} von ${liste.length}) …`);
    let inhalt = pruefe(await supabase.storage.from(ORDNER).download(pfad));
    if (gepackt) {
      inhalt = await new Response(inhalt.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
    }
    dateien.push(new File([inhalt], name));
  }
  return dateien;
}

export async function loesche({ id, dateien }) {
  if (dateien.length > 0) pruefe(await supabase.storage.from(ORDNER).remove(dateien.map((d) => d.pfad)));
  pruefe(await supabase.from(ORDNER).delete().eq('id', id));
}

/** STL-Dateien werden gepackt (gzip) deutlich kleiner. 3MF ist schon eine ZIP-Datei. */
async function packe(datei) {
  if (!/\.stl$/i.test(datei.name)) return { inhalt: datei, gepackt: false };
  const inhalt = await new Response(datei.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return { inhalt, gepackt: true };
}
