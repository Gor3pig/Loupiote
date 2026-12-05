// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// Only a thumbnail the thumbnailer of GNOME made already is used: Loupiote makes none, and
// reads nothing of the file itself. The system says where it is and whether it is still valid
// (the file did not change since).
const ATTRIBUTES = 'thumbnail::path,thumbnail::is-valid,thumbnail::failed';

/**
 * The thumbnail of a local file as an icon, or null when there is none (not made yet, outdated,
 * failed, or the question could not be answered). Never rejects; read without blocking.
 *
 * @param {string} uri
 * @param {Gio.Cancellable | null} cancellable
 * @returns {Promise<Gio.Icon | null>}
 */
export function readThumbnail(uri, cancellable) {
    return new Promise(resolve => {
        try {
            Gio.File.new_for_uri(uri).query_info_async(ATTRIBUTES, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_LOW, cancellable, (file, result) => {
                try {
                    const info = file.query_info_finish(result);
                    const path = info.get_attribute_byte_string('thumbnail::path');
                    const failed = info.has_attribute('thumbnail::failed') && info.get_attribute_boolean('thumbnail::failed');
                    const valid = info.has_attribute('thumbnail::is-valid') && info.get_attribute_boolean('thumbnail::is-valid');
                    resolve(path && valid && !failed ? new Gio.FileIcon({file: Gio.File.new_for_path(path)}) : null);
                } catch {
                    resolve(null);
                }
            });
        } catch {
            resolve(null);
        }
    });
}
