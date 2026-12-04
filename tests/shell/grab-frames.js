// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Run inside the test shell (started with --unsafe-mode) by capture-inner.sh, through the shell's
// Eval: saves a picture of a part of the screen, as the shell really drew it, at some of the
// frames that follow. Expects globalThis.grab = {directory, rect: [x, y, width, height], every}.
// Writes f_<number>.png and, in the directory, frames.txt: one line per picture with the frame
// number, the opacity of the launcher's window, the shift of its panel at that frame, and how
// much the picture varies (standard deviation of the red, in 0-255) along a strip of the panel's
// left padding, where only the background shows: over a test card, a blur flattens it, a window
// not drawn yet leaves it (see fade-inner.sh). The strip is found once the panel is shown; 'na'
// before.
// Setting globalThis.grab.next = true keeps the next frame whatever its number. globalThis.grab.stop() ends it.
(function () {
    const {Cogl, Gio, GLib, GdkPixbuf, Shell} = imports.gi;
    const state = globalThis.grab;
    const [x, y, width, height] = state.rect;
    const find = (actor, name) => {
        if ((actor.style_class || '').split(' ').includes(name))
            return actor;
        for (const child of actor.get_children()) {
            const found = find(child, name);
            if (found)
                return found;
        }
        return null;
    };
    state.frame = 0;
    state.saved = 0;
    state.notes = [];
    state.strip = null;
    const id = global.stage.connect('after-paint', (_stage, view) => {
        state.frame++;
        if (state.frame % state.every !== 0 && !state.next)
            return;
        state.next = false;
        const overlay = find(global.stage, 'loupiote-overlay');
        const panel = overlay ? find(overlay, 'loupiote-panel') : null;
        if (!state.strip && panel && overlay.mapped) {
            const [panelX, panelY] = panel.get_transformed_position();
            state.strip = [Math.round(panelX) + 3, Math.round(panelY) + 20, 8, 40];
        }
        const entry = {line: `${state.frame} ${overlay && overlay.mapped ? overlay.opacity : -1} ${panel ? panel.translation_y.toFixed(2) : 'none'}`, deviation: 'na'};
        const strip = state.strip;
        const number = String(state.saved++).padStart(4, '0');
        try {
            const from = view.get_framebuffer();
            const texture = Cogl.Texture2D.new_with_size(from.get_context(), width, height);
            from.blit(Cogl.Offscreen.new_with_texture(texture), x, y, 0, 0, width, height);
            const stream = Gio.MemoryOutputStream.new_resizable();
            Shell.Screenshot.composite_to_stream(texture, 0, 0, width, height, 1, null, 0, 0, 1, stream, (_source, result) => {
                Shell.Screenshot.composite_to_stream_finish(result);
                stream.close(null);
                const picture = GdkPixbuf.Pixbuf.new_from_stream(Gio.MemoryInputStream.new_from_bytes(stream.steal_as_bytes()), null);
                picture.savev(`${state.directory}/f_${number}.png`, 'png', [], []);
                if (strip) {
                    const pixels = picture.get_pixels();
                    const values = [];
                    for (let row = strip[1] - y; row < strip[1] - y + strip[3]; row++) {
                        for (let column = strip[0] - x; column < strip[0] - x + strip[2]; column++)
                            values.push(pixels[row * picture.get_rowstride() + column * picture.get_n_channels()]);
                    }
                    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
                    entry.deviation = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length).toFixed(1);
                }
            });
            state.notes.push(entry);
        } catch (error) {
            state.notes.push({line: `error ${error.message}`, deviation: 'na'});
        }
    });
    state.stop = () => {
        global.stage.disconnect(id);
        GLib.file_set_contents(`${state.directory}/frames.txt`, `${state.notes.map((n, i) => `${String(i).padStart(4, '0')} ${n.line} ${n.deviation}`).join('\n')}\n`);
        return `${state.saved} of ${state.frame} paints`;
    };
    return 'grabbing';
})()
