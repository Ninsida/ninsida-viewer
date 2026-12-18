// datei-eingang.js – Nimmt Dateien entgegen: per Drag-and-drop ins Fenster oder über einen Knopf.

/**
 * Ruft "beiDatei(datei)" auf, sobald jemand eine Datei hineinzieht oder auswählt.
 */
export function erstelleDateiEingang(knopf, beiDatei) {
  // --- Weg 1: Knopf "STL öffnen" ---
  // Ein unsichtbares Datei-Auswahlfeld des Browsers, das wir per Knopf öffnen
  const auswahl = document.createElement('input');
  auswahl.type = 'file';
  auswahl.accept = '.stl';
  auswahl.multiple = true;
  auswahl.hidden = true; // unsichtbar, aber Teil der Seite (manche Handy-Browser brauchen das)
  document.body.appendChild(auswahl);
  knopf.addEventListener('click', () => auswahl.click());
  auswahl.addEventListener('change', () => {
    verarbeite(auswahl.files);
    auswahl.value = ''; // zurücksetzen, damit dieselbe Datei erneut gewählt werden kann
  });

  // --- Weg 2: Drag-and-drop ---
  // "dragover" feuert ständig, während eine Datei über dem Fenster schwebt.
  // preventDefault() verhindert, dass der Browser die Datei einfach selbst öffnet.
  window.addEventListener('dragover', (ereignis) => {
    ereignis.preventDefault();
    document.body.classList.add('ziehen-aktiv'); // Rahmen als Hinweis einblenden
  });
  window.addEventListener('dragleave', (ereignis) => {
    // Nur ausblenden, wenn die Maus das Fenster ganz verlässt
    if (ereignis.relatedTarget === null) document.body.classList.remove('ziehen-aktiv');
  });
  window.addEventListener('drop', (ereignis) => {
    ereignis.preventDefault();
    document.body.classList.remove('ziehen-aktiv');
    verarbeite(ereignis.dataTransfer.files);
  });

  function verarbeite(dateien) {
    if (dateien.length === 0) return;
    // In Phase 1 laden wir genau eine Datei. Mehrere als Baugruppe kommen in Phase 2.
    beiDatei(dateien[0], dateien.length);
  }
}
