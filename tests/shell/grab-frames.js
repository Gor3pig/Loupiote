// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Run inside the test shell (started with --unsafe-mode) by capture-inner.sh, through the shell's
// Eval: saves a picture of a part of the screen, as the shell really drew it, at some of the
// frames that follow. Expects globalThis.grab = {directory, rect: [x, y, width, height] in screen pixels, every}.
// Writes f_<number>.png and, in the directory, frames.txt: one line per picture with the frame
// number, the opacity of the launcher's window, the shift of its panel at that frame, and how
// much the picture varies (standard deviation of the red, in 0-255) along a strip of the panel's
// left padding, where only the background shows: over a test card, a blur flattens it, a window
// not drawn yet leaves it (see fade.sh). The strip is found once the panel is shown; 'na'
// before. Then the width, in screen pixels, of the transition from 10 % to 90 % of the step that a
// black and white test card (CAPTURE_BARS=edge) has behind the panel, measured along a row of its
// bottom padding: how far the blur spreads. Then the scale of the monitor, and the opacity of the
// menu of actions (-1 when there is none), and the mean of the red along the strip (0-255).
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
        const menuActor = find(global.stage, 'loupiote-context-menu');
        const panel = overlay ? find(overlay, 'loupiote-panel') : null;
        if (!state.strip && panel && overlay.mapped) {
            const [panelX, panelY] = panel.get_transformed_position();
            const scale = view.get_scale();
            state.strip = [Math.round((panelX + 3) * scale), Math.round((panelY + 20) * scale), Math.round(8 * scale), Math.round(40 * scale)];
            state.row = [Math.round((panelX + 8) * scale), Math.round((panelY + panel.height - 8) * scale), Math.round((panel.width - 16) * scale)];
        }
        const entry = {line: `${state.frame} ${overlay && overlay.mapped ? overlay.opacity : -1} ${panel ? panel.translation_y.toFixed(2) : 'none'}`, deviation: 'na', edge: 'na', scale: view.get_scale(), menu: menuActor ? menuActor.get_paint_opacity() : -1, mean: 'na'};
        const strip = state.strip;
        const row = state.row;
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
                    for (let line = strip[1] - y; line < strip[1] - y + strip[3]; line++) {
                        for (let column = strip[0] - x; column < strip[0] - x + strip[2]; column++)
                            values.push(pixels[line * picture.get_rowstride() + column * picture.get_n_channels()]);
                    }
                    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
                    entry.mean = mean.toFixed(1);
                    entry.deviation = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length).toFixed(1);
                    const line = [];
                    for (let column = row[0] - x; column < row[0] - x + row[2]; column++)
                        line.push(pixels[(row[1] - y) * picture.get_rowstride() + column * picture.get_n_channels()]);
                    // The two sides of the step (the middle of each end), then where it crosses 10 % and 90 % of the way.
                    const side = part => [...part].sort((a, b) => a - b)[Math.floor(part.length / 2)];
                    const tenth = Math.floor(line.length / 10);
                    const low = side(line.slice(0, tenth));
                    const high = side(line.slice(-tenth));
                    if (high - low >= 30) {
                        const middle = Math.floor(line.length / 2);
                        let before = middle;
                        while (before > 0 && line[before] > low + (high - low) * 0.1)
                            before--;
                        let to = middle;
                        while (to < line.length - 1 && line[to] < low + (high - low) * 0.9)
                            to++;
                        entry.edge = (to - before).toString();
                    }
                }
            });
            state.notes.push(entry);
        } catch (error) {
            state.notes.push({line: `error ${error.message}`, deviation: 'na'});
        }
    });
    state.stop = () => {
        global.stage.disconnect(id);
        GLib.file_set_contents(`${state.directory}/frames.txt`, `${state.notes.map((n, i) => `${String(i).padStart(4, '0')} ${n.line} ${n.deviation} ${n.edge} ${n.scale} ${n.menu} ${n.mean}`).join('\n')}\n`);
        return `${state.saved} of ${state.frame} paints`;
    };
    return 'grabbing';
})()
