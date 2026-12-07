// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Stands in for the LocalSearch file index in the test session: an in-memory
// database with a few made-up files, published on the bus under the name
// LocalSearch uses, so the extension connects to it exactly as it would to the
// real index.
//
//   gjs -m tests/shell/index-service.js
//
// Run it inside the private test bus only: the name is owned for as long as it runs.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Tracker from 'gi://Tracker';

// A third element is the text of the document, as the index reads it (for "In Contents").
const FILES = [
    // Found by its name and by its content: shown once, in the files.
    ['/home/tester/Documents', 'Quokka annuel.odt', 'Le bilan annuel des quokkas du jardin.'],
    // Found by its content only.
    ['/home/tester/Documents', 'Notes diverses.txt', 'Penser au devis de la zibeline avant mars, sinon le chantier glisse.'],
    // A word of a quick setting in a document: the quick setting still comes first.
    ['/home/tester/Documents', 'Lecture du soir.txt', 'Le mode sombre repose les yeux.'],
    ['/home/tester/Documents', 'Quokka trimestriel.odt'],
    ['/home/tester/Documents', 'Facture mars.pdf'],
    ['/home/tester/Images', 'quokka-photo.png'],
    // A folder too long for the line of its row: its date and size must still be seen.
    ['/home/tester/Documents/Comptabilité et gestion/Exercice 2026/Factures des clients à traiter/Pièces justificatives numérisées en attente de classement', 'sphinx-inventaire.odt'],
    ['/home/tester/.cache', 'quokka-cache.txt'],
    ['/home/tester/projet/node_modules/lib', 'quokka.js'],
    // Folders end with "/": kept as a file whose content is an nfo:Folder, as LocalSearch does.
    ['/home/tester/Documents', 'Pinsonnet/'],
    ['/home/tester/Documents/Archives', 'Pinsonnet 2025/'],
    ['/home/tester/Documents/Pinsonnet', 'pinsonnet-mars.ods'],
    ['/home/tester/.cache', 'pinsonnet-cache/'],
    // The syntax of a search: a word nothing else has, files of known ages (a fourth element: hours ago).
    ['/home/tester/Documents', 'Zebrure compte.odt', null, 100 * 24],
    ['/home/tester/Documents', 'Zebrure brouillon.odt', null, 100 * 24],
    // A minute ago: in the last 7 days, and never in the week before this one (3 days ago was, on a Monday).
    ['/home/tester/Documents', 'Zebrure recent.odt', null, 1 / 60],
    ['/home/tester/Documents', 'Zebrure vieux.odt', null, 800 * 24],
];

// INDEX_DEMO=en or fr: made-up everyday files instead, for the screenshots of the README.
const DEMO = {
    en: [
        ['/home/tester/Documents', 'Project plan.odt'], ['/home/tester/Documents', 'House budget.ods', 'Roof (quote from Martin) 12,400, paid in two parts.'],
        ['/home/tester/Documents/House', 'roof-quote-2026.pdf'], ['/home/tester/Documents', 'Spring works.odt', 'Ask again for the roof quote before March, or the works will slip.'],
        ['/home/tester/Documents', 'Invoice March.pdf'], ['/home/tester/Documents', 'Invoice February.pdf'],
        ['/home/tester/Documents', 'Meeting notes.md'], ['/home/tester/Pictures', 'Holiday by the sea.jpg'],
        ['/home/tester/Pictures', 'Profile picture.png'], ['/home/tester/Music', 'Morning playlist.ogg'],
        ['/home/tester/Documents', 'Invoices/'],
    ],
    fr: [
        ['/home/tester/Documents', 'Plan du projet.odt'], ['/home/tester/Documents', 'Budget maison.ods', 'Toiture (devis Martin) 12 400 €, à payer en deux fois.'],
        ['/home/tester/Documents', 'Facture mars.pdf'], ['/home/tester/Documents', 'Facture février.pdf'],
        ['/home/tester/Documents/Maison', 'devis-toiture-2026.pdf'], ['/home/tester/Documents', 'Travaux printemps.odt', 'Il faudra relancer le devis de la toiture avant mars, sinon le chantier glisse.'],
        ['/home/tester/Documents', 'Notes de réunion.md'], ['/home/tester/Images', 'Vacances à la mer.jpg'],
        ['/home/tester/Images', 'Photo de profil.png'], ['/home/tester/Musique', 'Playlist du matin.ogg'],
        ['/home/tester/Documents', 'Factures/'],
    ],
};
const demo = DEMO[GLib.getenv('INDEX_DEMO') ?? ''];
if (demo)
    FILES.splice(0, FILES.length, ...demo);

// INDEX_EXTRA=<n> adds n more files, to see the list scroll.
for (let i = 1; i <= Number(GLib.getenv('INDEX_EXTRA') ?? 0); i++)
    FILES.push(['/home/tester/Archives', `quokka-archive-${String(i).padStart(2, '0')}.txt`]);

// INDEX_REAL_FILE=<path> adds a file that really exists (for the actions that need one).
const realFile = GLib.getenv('INDEX_REAL_FILE');
if (realFile)
    FILES.push([GLib.path_get_dirname(realFile), GLib.path_get_basename(realFile)]);
// INDEX_IMAGE_FILE=<path> adds an image that really exists (for the thumbnails).
const imageFile = GLib.getenv('INDEX_IMAGE_FILE');
if (imageFile)
    FILES.push([GLib.path_get_dirname(imageFile), GLib.path_get_basename(imageFile)]);

const database = Tracker.SparqlConnection.new(
    Tracker.SparqlConnectionFlags.NONE, null, Tracker.sparql_get_ontology_nepomuk(), null);
// Each made-up file has an age and a size of its own, from its name, so that screenshots show a variety.
const spread = (name, modulo) => [...name].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) % 1000003, 7) % modulo;
for (const [folder, listed, text, hoursAgo] of FILES) {
    const isFolder = listed.endsWith('/');
    const name = isFolder ? listed.slice(0, -1) : listed;
    const url = `file://${folder.split("/").map(encodeURIComponent).join("/")}/${encodeURIComponent(name)}`;
    const modified = new Date(Date.now() - (hoursAgo ?? spread(name, 45) * 24 + 5) * 3600 * 1000).toISOString().replace(/\.\d+Z$/, 'Z');
    database.update(
        `INSERT DATA { <${url}> a nfo:FileDataObject ; nie:url "${url}" ; nfo:fileName "${name}" ; ` +
        `nfo:fileLastModified "${modified}" ; nfo:fileSize ${(spread(name, 900) + 30) * 1000} . }`, null);
    if (isFolder) {
        database.update(
            `INSERT DATA { <${url}#content> a nfo:Folder ; nie:isStoredAs <${url}> ; nie:mimeType "inode/directory" . }`, null);
    } else if (text) {
        database.update(
            `INSERT DATA { <${url}#content> a nfo:Document ; nie:isStoredAs <${url}> ; nie:plainTextContent "${text}" . }`, null);
    }
}

const bus = Gio.bus_get_sync(Gio.BusType.SESSION, null);
const endpoint = Tracker.EndpointDBus.new(database, bus, null, null);
Gio.bus_own_name_on_connection(bus, 'org.freedesktop.LocalSearch3', Gio.BusNameOwnerFlags.NONE, null, null);

// INDEX_MINER_FILE=<file>: also publishes a stand-in for the indexer's own interface (what it is doing
// and how far it is), which reads "<status>|<progress>" from that file each time it is asked.
const minerFile = GLib.getenv('INDEX_MINER_FILE');
if (minerFile) {
    const facts = () => {
        try {
            const [, bytes] = GLib.file_get_contents(minerFile);
            const [status, progress] = new TextDecoder().decode(bytes).trim().split('|');
            return [status, Number(progress)];
        } catch {
            return ['Idle', 1];
        }
    };
    const miner = Gio.DBusExportedObject.wrapJSObject(`<node><interface name="org.freedesktop.Tracker3.Miner">
        <method name="GetStatus"><arg type="s" direction="out"/></method>
        <method name="GetProgress"><arg type="d" direction="out"/></method>
    </interface></node>`, {GetStatus: () => facts()[0], GetProgress: () => facts()[1]});
    miner.export(bus, '/org/freedesktop/Tracker3/Miner/Files');
    Gio.bus_own_name_on_connection(bus, 'org.freedesktop.Tracker3.Miner.Files', Gio.BusNameOwnerFlags.NONE, null, null);
    globalThis.miner = miner;
}
print('index ready');

// Keep the endpoint alive for as long as the test runs.
globalThis.endpoint = endpoint;
new GLib.MainLoop(null, false).run();
