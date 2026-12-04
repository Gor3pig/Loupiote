// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import St from 'gi://St';

// The drop shadow of a window that lets its background through, drawn outside its rounded outline
// only. The shell draws a box-shadow behind the whole box, whatever its background: under a
// see-through background it shows through, darkening and clouding what should be clear glass. The
// shadow here is the same Gaussian shadow, computed in the shader (no picture to blur), and
// left out where the box is.

const NAME = 'loupiote-shadow';

// A Gaussian blur of a box with rounded corners, in closed form: the box is cut in thin slices,
// each one a blurred segment (a difference of two error functions), weighted by the Gaussian
// across the slices. The error function is the Abramowitz and Stegun approximation (7.1.27).
const DECLARATIONS = `
uniform vec2 loupiote_box;
uniform vec4 loupiote_shadow;
uniform vec4 loupiote_look;
uniform vec4 loupiote_color;

float loupiote_erf(float x) {
    float a = abs(x);
    float t = 1.0 + (0.278393 + (0.230389 + 0.078108 * a * a) * a) * a;
    t *= t;
    return sign(x) * (1.0 - 1.0 / (t * t));
}

// How much of a slice of the box, at the height y from its middle, the blur puts at x from its middle.
float loupiote_slice(float x, float y, vec2 half_box, float radius, float sigma) {
    float below = min(half_box.y - radius - abs(y), 0.0);
    float reach = half_box.x - radius + sqrt(max(0.0, radius * radius - below * below));
    float scale = 0.70710678 / sigma;
    return 0.5 * (loupiote_erf((x + reach) * scale) - loupiote_erf((x - reach) * scale));
}

float loupiote_blurred_box(vec2 point, vec2 half_box, float radius, float sigma) {
    float from = clamp(-3.0 * sigma, point.y - half_box.y, point.y + half_box.y);
    float to = clamp(3.0 * sigma, point.y - half_box.y, point.y + half_box.y);
    float step = (to - from) / 6.0;
    float across = from + step * 0.5;
    float total = 0.0;
    for (int i = 0; i < 6; i++) {
        float weight = exp(-across * across / (2.0 * sigma * sigma)) / (2.50662827 * sigma);
        total += loupiote_slice(point.x, point.y - across, half_box, radius, sigma) * weight * step;
        across += step;
    }
    return total;
}

// 1 inside the rounded outline of the box, 0 outside, in between on the pixels it crosses.
float loupiote_in_box(vec2 point) {
    vec2 middle = loupiote_box * 0.5;
    vec2 from_middle = point - middle;
    float radius = loupiote_look.x;
    vec2 past = abs(from_middle) - middle + radius;
    float distance = length(max(past, 0.0)) + min(max(past.x, past.y), 0.0) - radius;
    return clamp(0.5 - distance / loupiote_look.y, 0.0, 1.0);
}`;
const CODE = `
vec2 point = cogl_tex_coord0_in.xy;
vec2 half_box = loupiote_box * 0.5 + loupiote_shadow.w;
float blurred = loupiote_blurred_box(point - loupiote_box * 0.5 - loupiote_shadow.xy, half_box, loupiote_look.x + loupiote_shadow.w, loupiote_shadow.z);
cogl_color_out = loupiote_color * (blurred * (1.0 - loupiote_in_box(point)));`;

// Where the blur has faded to nothing, in sigmas.
const REACH_SIGMAS = 3;

/**
 * Draws the shadow a stylesheet gives an actor (its box-shadow, which the actor itself must not
 * draw), outside the actor's box only.
 */
export const OutsideShadow = GObject.registerClass(class LoupioteOutsideShadow extends Clutter.Effect {
    _spec = null;
    _pipeline = null;
    _made = '';
    _opacity = -1;
    _failed = false;

    /** What the box-shadow is: offsets and blur in layout pixels, spread, and the colour (0-255). */
    set spec(spec) {
        this._spec = spec;
        this._made = '';
        this.queue_repaint();
    }

    vfunc_modify_paint_volume(volume) {
        if (!this._spec)
            return true;
        const {xoffset, yoffset, blur, spread} = this._spec;
        const margin = Math.ceil(REACH_SIGMAS * blur / 2 + Math.max(Math.abs(xoffset), Math.abs(yoffset)) + Math.max(spread, 0));
        const origin = volume.get_origin();
        origin.x -= margin;
        origin.y -= margin;
        volume.set_origin(origin);
        volume.set_width(volume.get_width() + 2 * margin);
        volume.set_height(volume.get_height() + 2 * margin);
        return true;
    }

    vfunc_paint_node(node, paintContext, _flags) {
        const actor = this.get_actor();
        if (this._spec && !this._failed) {
            try {
                this._paintShadow(node, actor, paintContext);
            } catch (error) {
                // Reported once; the window is then drawn as the stylesheet says (its own shadow is lost).
                this._failed = true;
                console.error(`[Loupiote] drawing the shadow failed: ${error.message}`);
            }
        }
        node.add_child(Clutter.ActorNode.new(actor, -1));
    }

    _paintShadow(node, actor, paintContext) {
        const [width, height] = actor.get_size();
        const scale = actor.get_resource_scale();
        const {xoffset, yoffset, blur, spread, color} = this._spec;
        const radius = actor instanceof St.Widget ? actor.get_theme_node().get_border_radius(St.Corner.TOPLEFT) : 0;
        const margin = Math.ceil(REACH_SIGMAS * blur / 2 + Math.max(Math.abs(xoffset), Math.abs(yoffset)) + Math.max(spread, 0));
        const shown = actor.get_paint_opacity();
        const made = [width, height, scale, radius].join(' ');
        if (this._pipeline === null) {
            const context = paintContext.get_framebuffer().get_context();
            this._pipeline = Cogl.Pipeline.new(context);
            // A texture only to have texture coordinates, which carry the position in layout pixels.
            this._pipeline.set_layer_texture(0, Cogl.Texture2D.new_with_size(context, 1, 1));
            this._pipeline.add_snippet(Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, CODE));
        }
        if (made !== this._made) {
            this._pipeline.set_uniform_float(this._pipeline.get_uniform_location('loupiote_box'), 2, 1, [width, height]);
            this._pipeline.set_uniform_float(this._pipeline.get_uniform_location('loupiote_shadow'), 4, 1, [xoffset, yoffset, Math.max(blur / 2, 0.01), spread]);
            this._pipeline.set_uniform_float(this._pipeline.get_uniform_location('loupiote_look'), 4, 1, [radius, 1 / scale, 0, 0]);
            this._made = made;
            this._opacity = -1;
        }
        if (shown !== this._opacity) {
            // Premultiplied, at the opacity the actor is drawn with.
            const alpha = color.alpha / 255 * shown / 255;
            this._pipeline.set_uniform_float(this._pipeline.get_uniform_location('loupiote_color'), 4, 1,
                [color.red / 255 * alpha, color.green / 255 * alpha, color.blue / 255 * alpha, alpha]);
            this._opacity = shown;
        }
        const area = new Clutter.ActorBox({x1: -margin, y1: -margin, x2: width + margin, y2: height + margin});
        const pipelineNode = Clutter.PipelineNode.new(this._pipeline);
        pipelineNode.add_texture_rectangle(area, area.x1, area.y1, area.x2, area.y2);
        node.add_child(pipelineNode);
    }
});

/**
 * Takes over the box-shadow of an actor's stylesheet (true), or gives it back (false). Taken over,
 * the actor must be given `box-shadow: none` by its own style; the spec is what the stylesheet
 * said, read before.
 *
 * @param {St.Widget} actor
 * @param {{xoffset: number, yoffset: number, blur: number, spread: number, color: object}|null} spec
 */
export function setOutsideShadow(actor, spec) {
    const effect = actor.get_effect(NAME);
    if (spec === null) {
        if (effect)
            actor.remove_effect(effect);
        return;
    }
    if (effect) {
        effect.spec = spec;
        return;
    }
    const added = new OutsideShadow();
    added.spec = spec;
    // First of the effects: the blur, added later, then sees the actor as it is.
    actor.add_effect_with_name(NAME, added);
}

/**
 * The outer box-shadow a stylesheet gives an actor, or null when it has none (or an inset one,
 * which stays the shell's).
 *
 * @param {St.Widget} actor
 */
export function boxShadowOf(actor) {
    const [found, shadow] = actor.get_theme_node().lookup_shadow('box-shadow', false);
    if (!found || !shadow || shadow.inset || !(shadow.blur >= 0))
        return null;
    return {
        xoffset: shadow.xoffset,
        yoffset: shadow.yoffset,
        blur: shadow.blur,
        spread: shadow.spread,
        color: {red: shadow.color.red, green: shadow.color.green, blue: shadow.color.blue, alpha: shadow.color.alpha},
    };
}
