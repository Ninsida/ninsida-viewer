// bibliothek.js – Das Fenster "Bibliothek": anmelden, Modelle speichern, öffnen und löschen.

import * as online from './online.js';

/**
 * Baut das Fenster. Vom Viewer werden gebraucht:
 *   holeStand()               → { dateien, name, einstellungen, vorschaubild }
 *   oeffne(dateien, modell)   lädt Dateien und stellt die gespeicherten Einstellungen wieder her
 */
export function erstelleBibliothek({ knopf, fenster, holeStand, oeffne }) {
  const finde = (name) => fenster.querySelector(`#bib-${name}`);
  const meldung = finde('meldung');
  const name = finde('name');
  const typ = finde('typ');
  const notizen = finde('notizen');

  let nutzer = null;
  let offen = null; // Nummer des gerade geöffneten Online-Modells, null = noch nicht gespeichert
  let beschaeftigt = false;

  knopf.addEventListener('click', () => {
    fenster.showModal();
    zeige();
    if (nutzer) versuche(ladeListe);
  });
  finde('schliessen').addEventListener('click', () => fenster.close());

  if (online.istEingerichtet) {
    online.beiLogin((neuer) => {
      const wechsel = neuer?.id !== nutzer?.id;
      nutzer = neuer;
      if (!wechsel) return; // z. B. nur der Login wurde verlängert
      if (!nutzer) {
        offen = null;
        finde('liste').replaceChildren();
      }
      zeige();
      if (nutzer && fenster.open) versuche(ladeListe);
    });
  }

  // ---------- Login ----------
  finde('login').addEventListener('submit', (ereignis) => {
    ereignis.preventDefault();
    versuche(async () => {
      melde('Melde an …');
      await online.meldeAn(finde('email').value.trim(), finde('passwort').value);
      finde('passwort').value = '';
      melde('');
    });
  });
  finde('abmelden').addEventListener('click', () => versuche(online.meldeAb));

  // ---------- Speichern ----------
  finde('speichern').addEventListener('click', () => versuche(() => speichere(false)));
  finde('kopie').addEventListener('click', () => versuche(() => speichere(true)));

  async function speichere(alsNeues) {
    const stand = holeStand();
    const angaben = {
      name: name.value.trim() || stand.name,
      typ: typ.value,
      notizen: notizen.value,
      vorschaubild: stand.vorschaubild,
      ...stand.einstellungen, // teile, lichtquellen, schnitte
    };
    if (offen && !alsNeues) {
      melde('Speichere …');
      await online.aendere(offen, angaben);
    } else {
      offen = await online.legeAn(angaben, stand.dateien, melde);
    }
    await ladeListe();
    zeige();
    melde(`„${angaben.name}“ ist gespeichert.`);
  }

  // ---------- Liste ----------
  async function ladeListe() {
    const modelle = await online.holeListe();
    finde('liste').replaceChildren(...modelle.map(karte));
    finde('leer').hidden = modelle.length > 0;
    const summe = modelle.flatMap((m) => m.dateien).reduce((bytes, d) => bytes + d.groesse, 0);
    finde('platz').textContent = `${(summe / 1048576).toFixed(1).replace('.', ',')} MB von 1000 MB belegt`;
  }

  function karte(modell) {
    const element = document.createElement('article');
    element.className = 'bib-karte';

    const bild = document.createElement('img');
    bild.alt = '';
    // Nur Bilder annehmen, die der Viewer selbst erzeugt hat
    if (modell.vorschaubild?.startsWith('data:image/jpeg;base64,')) bild.src = modell.vorschaubild;

    const titel = document.createElement('strong');
    titel.textContent = modell.name;
    const info = document.createElement('small');
    info.textContent = `${modell.typ} · ${new Date(modell.geaendert).toLocaleDateString('de-DE')}`;
    const notiz = document.createElement('small');
    notiz.className = 'bib-notiz';
    notiz.textContent = modell.notizen;

    const auf = document.createElement('button');
    auf.type = 'button';
    auf.className = 'haupt';
    auf.textContent = 'Öffnen';
    auf.addEventListener('click', () => versuche(() => oeffneModell(modell.id)));
    const weg = document.createElement('button');
    weg.type = 'button';
    weg.textContent = 'Löschen';
    weg.addEventListener('click', () => {
      if (!confirm(`„${modell.name}“ online endgültig löschen? Deine Datei auf dem Mac bleibt.`)) return;
      versuche(async () => {
        melde('Lösche …');
        await online.loesche(modell);
        if (offen === modell.id) offen = null;
        await ladeListe();
        zeige();
        melde(`„${modell.name}“ ist gelöscht.`);
      });
    });

    const knoepfe = document.createElement('div');
    knoepfe.append(auf, weg);
    element.append(bild, titel, info, notiz, knoepfe);
    return element;
  }

  async function oeffneModell(id) {
    melde('Öffne …');
    const modell = await online.holeModell(id);
    const dateien = await online.holeDateien(modell.dateien, melde);
    await oeffne(dateien, modell);
    offen = id;
    name.value = modell.name;
    typ.value = modell.typ;
    notizen.value = modell.notizen;
    melde('');
    fenster.close();
  }

  // ---------- Anzeige ----------
  /** Den passenden Bereich zeigen: nicht eingerichtet, anmelden oder Bibliothek. */
  function zeige() {
    finde('fehlt').hidden = online.istEingerichtet;
    finde('login').hidden = !online.istEingerichtet || Boolean(nutzer);
    finde('inhalt').hidden = !nutzer;
    if (!nutzer) return;
    finde('nutzer').textContent = nutzer.email;
    const { dateien, name: vorschlag } = holeStand(false);
    const speicherbar = dateien.length > 0;
    finde('aktuell').hidden = !speicherbar;
    finde('nichts').hidden = speicherbar;
    if (!name.value) name.value = vorschlag;
    finde('speichern').textContent = offen ? 'Änderungen speichern' : 'Speichern';
    finde('kopie').hidden = !offen;
  }

  function melde(text, istFehler = false) {
    meldung.textContent = text;
    meldung.classList.toggle('fehler', istFehler);
  }

  /** Führt etwas aus und zeigt Fehler verständlich an. Immer nur eine Sache gleichzeitig. */
  async function versuche(aufgabe) {
    if (beschaeftigt) return;
    beschaeftigt = true;
    fenster.classList.add('beschaeftigt');
    try {
      await aufgabe();
    } catch (fehler) {
      console.error(fehler);
      melde(uebersetze(fehler), true);
    } finally {
      beschaeftigt = false;
      fenster.classList.remove('beschaeftigt');
    }
  }

  return {
    /** Der Nutzer hat eigene Dateien geladen: Das ist ein neues, noch nicht gespeichertes Modell. */
    neuesModell() {
      offen = null;
      name.value = '';
      notizen.value = '';
      typ.value = 'Teil';
      melde('');
    },
  };
}

function uebersetze(fehler) {
  const text = fehler.message || String(fehler);
  if (/invalid login credentials/i.test(text)) return 'E-Mail oder Passwort stimmt nicht.';
  if (/failed to fetch|network|load failed/i.test(text)) {
    return 'Keine Verbindung zu Supabase. Bist du online? Nach 7 Tagen Pause muss das Projekt im Dashboard neu gestartet werden.';
  }
  if (/exceeded the maximum allowed size/i.test(text)) return 'Eine Datei ist größer als 50 MB.';
  if (/jwt|session/i.test(text)) return 'Dein Login ist abgelaufen. Melde dich bitte neu an.';
  return text;
}
