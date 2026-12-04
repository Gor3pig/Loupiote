// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Counts the pixels that differ by more than 2 levels between two pictures, in a region, leaving out
// a rectangle inside it.
//
//   gjs -m tests/shell/framediff.js <a.png> <b.png> <x0> <y0> <x1> <y1> [<hole x0> <hole y0> <hole x1> <hole y1>]
import GdkPixbuf from 'gi://GdkPixbuf';

const [first, second, ...numbers] = ARGV;
const [x0, y0, x1, y1, h0 = 0, h1 = 0, h2 = 0, h3 = 0] = numbers.map(Number);
const a = GdkPixbuf.Pixbuf.new_from_file(first);
const b = GdkPixbuf.Pixbuf.new_from_file(second);
if (a.get_width() !== b.get_width() || a.get_height() !== b.get_height()) {
    print('error: the pictures differ in size');
    imports.system.exit(2);
}
const pixelsA = a.get_pixels();
const pixelsB = b.get_pixels();
const stride = a.get_rowstride();
const step = a.get_n_channels();
let count = 0;
for (let y = y0; y < Math.min(y1, a.get_height()); y++) {
    for (let x = x0; x < Math.min(x1, a.get_width()); x++) {
        if (x >= h0 && x < h2 && y >= h1 && y < h3)
            continue;
        const at = y * stride + x * step;
        for (let c = 0; c < 3; c++) {
            if (Math.abs(pixelsA[at + c] - pixelsB[at + c]) > 2) {
                count++;
                break;
            }
        }
    }
}
print(count);
