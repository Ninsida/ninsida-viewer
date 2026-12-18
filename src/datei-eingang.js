// datei-eingang.js – Nimmt Dateien entgegen: per Drag-and-drop ins Fenster oder über einen Knopf.

/**
 * Ruft "beiDateien(liste)" auf, sobald jemand Dateien hineinzieht oder auswählt.
 * Es können mehrere Dateien auf einmal sein (z. B. alle Teile einer Lampe).
 */
export function erstelleDateiEingang(knopf, beiDateien) {
  // --- Weg 1: Knopf "Datei öffnen" ---
  // Ein unsichtbares Datei-Auswahlfeld des Browsers, das wir per Knopf öffnen
  const auswahl = document.createElement('input');
  auswahl.type = 'file';
  auswahl.accept = '.stl,.3mf';
  auswahl.multiple = true; // mehrere Dateien gleichzeitig erlaubt (Cmd-Taste beim Auswählen)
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
    // FileList in eine normale Liste (Array) umwandeln, damit man bequem damit arbeiten kann
    beiDateien(Array.from(dateien));
  }
}
