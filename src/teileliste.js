// teileliste.js – Liste aller Teile des Modells: ein-/ausblenden und isolieren.
//
// Häkchen         = Teil ein- oder ausblenden
// Klick auf Namen = nur dieses Teil zeigen (isolieren); nochmal klicken = wieder alle zeigen

/**
 * Füllt das HTML-Element "liste" mit einer Zeile pro Teil der Baugruppe.
 * "beiAenderung" wird aufgerufen, wenn ein Teil ein- oder ausgeblendet wurde.
 */
export function zeigeTeileliste(liste, gruppe, beiAenderung) {
  liste.innerHTML = ''; // alte Einträge löschen

  // Alle Meshes (sichtbare Teile) der Gruppe einsammeln
  const teile = [];
  gruppe.traverse((objekt) => {
    if (objekt.isMesh) teile.push(objekt);
  });

  // Bei nur einem Teil (z. B. dem Testwürfel) braucht es keine Liste
  liste.hidden = teile.length < 2;
  if (liste.hidden) return;

  const ueberschrift = document.createElement('div');
  ueberschrift.className = 'teileliste-titel';
  ueberschrift.textContent = `Teile (${teile.length})`;
  liste.appendChild(ueberschrift);

  let isoliertesTeil = null; // merkt sich, welches Teil gerade isoliert ist
  const haekchen = []; // alle Häkchen, damit wir sie gemeinsam umschalten können

  teile.forEach((teil) => {
    const zeile = document.createElement('div');
    zeile.className = 'teil-zeile';

    // Häkchen zum Ein-/Ausblenden
    const kasten = document.createElement('input');
    kasten.type = 'checkbox';
    kasten.checked = teil.visible;
    kasten.addEventListener('change', () => {
      teil.visible = kasten.checked;
      beiAenderung();
    });
    haekchen.push(kasten);

    // Farbpunkt in der Farbe des Teils
    const punkt = document.createElement('span');
    punkt.className = 'farbpunkt';
    punkt.style.background = '#' + teil.material.color.getHexString();

    // Name als Knopf: Klick isoliert das Teil
    const name = document.createElement('button');
    name.type = 'button';
    name.className = 'teil-name';
    name.textContent = teil.name || 'Teil';
    name.title = 'Klicken: nur dieses Teil zeigen';
    name.addEventListener('click', () => {
      isoliertesTeil = isoliertesTeil === teil ? null : teil;
      teile.forEach((anderes, i) => {
        const sichtbar = isoliertesTeil === null || anderes === isoliertesTeil;
        anderes.visible = sichtbar;
        haekchen[i].checked = sichtbar;
      });
      beiAenderung();
    });

    zeile.append(kasten, punkt, name);
    liste.appendChild(zeile);
  });
}

/** Farbpunkte an die gerade gezeigten Farben anpassen (Teilefarbe oder Filament). */
export function faerbePunkte(liste, gruppe) {
  liste.querySelectorAll('.farbpunkt').forEach((punkt, i) => {
    punkt.style.background = '#' + gruppe.children[i].material.color.getHexString();
  });
}
