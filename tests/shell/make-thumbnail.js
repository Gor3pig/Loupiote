// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Makes a real image and the thumbnail GNOME would have made for it, in a cache folder of the test's
// own (the image is plain red, the thumbnail a landscape, so that they cannot be taken for one another).
//
//   gjs -m tests/shell/make-thumbnail.js <image.png> <cache folder>

import Gio from 'gi://Gio';
import GdkPixbuf from 'gi://GdkPixbuf';
import GLib from 'gi://GLib';

const [imagePath, cacheDir] = ARGV;
if (!imagePath || !cacheDir) {
    printerr('usage: make-thumbnail.js <image.png> <cache folder>');
    imports.system.exit(2);
}

const solid = (width, height, rgba) => {
    const pixbuf = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, width, height);
    pixbuf.fill(rgba);
    return pixbuf;
};

// A picture with a sky and a hill, so that it is plain at any size that it is a picture and not an icon.
const picture = (width, height) => {
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const hill = y > height * 0.55 + Math.sin(x / width * 6) * height * 0.08;
            const at = (y * width + x) * 4;
            data.set(hill ? [40, 150 - Math.floor(y / height * 60), 60, 255] : [90 + Math.floor(y / height * 100), 160 + Math.floor(y / height * 60), 235, 255], at);
        }
    }
    return GdkPixbuf.Pixbuf.new_from_bytes(GLib.Bytes.new(data), GdkPixbuf.Colorspace.RGB, true, 8, width, height, width * 4);
};

solid(256, 192, 0xcc2222ff).savev(imagePath, 'png', [], []);
const file = Gio.File.new_for_path(imagePath);
const mtime = file.query_info('time::modified', Gio.FileQueryInfoFlags.NONE, null).get_attribute_uint64('time::modified');
const uri = file.get_uri();
const folder = GLib.build_filenamev([cacheDir, 'thumbnails', 'normal']);
GLib.mkdir_with_parents(folder, 0o700);
const name = `${GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, uri, -1)}.png`;
picture(128, 96).savev(GLib.build_filenamev([folder, name]), 'png', ['tEXt::Thumb::URI', 'tEXt::Thumb::MTime'], [uri, String(mtime)]);
print(GLib.build_filenamev([folder, name]));
