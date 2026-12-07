// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {backgroundWithAlpha} from '../core/appearance.js';
import {boxShadowOf, setOutsideShadow} from './shadow.js';

const BLUR_NAME = 'loupiote-blur';
const BLUR_END_NAME = 'loupiote-blur-end';

// How much of a pixel is inside the actor's rounded outline (its size and the radii of its corners,
// in pixels): 1 inside, 0 outside, in between on the pixels the outline crosses.
const OUTLINE_DECLARATIONS = `
uniform vec2 loupiote_size;
uniform vec4 loupiote_radii;

float loupiote_inside(vec2 point) {
    vec2 middle = loupiote_size * 0.5;
    vec2 from_middle = point - middle;
    vec2 pair = from_middle.y < 0.0 ? loupiote_radii.xy : loupiote_radii.wz;
    float radius = from_middle.x < 0.0 ? pair.x : pair.y;
    vec2 past = abs(from_middle) - middle + radius;
    float distance = length(max(past, 0.0)) + min(max(past.x, past.y), 0.0) - radius;
    return clamp(0.5 - distance, 0.0, 1.0);
}`;
const OUTLINE_CODE = 'cogl_color_out *= loupiote_inside(cogl_tex_coord0_in.xy * loupiote_size);';
// St.Corner in the order of loupiote_radii.
const CORNERS = [St.Corner.TOPLEFT, St.Corner.TOPRIGHT, St.Corner.BOTTOMRIGHT, St.Corner.BOTTOMLEFT];

/**
 * The shell's blur of what is behind an actor, kept to the actor's rounded outline. The shell
 * blurs the whole rectangle of the actor, which shows around rounded corners: here its blur is
 * drawn into a picture of the actor's size first, and only what is inside the outline goes from
 * there to the screen. The blur itself is the shell's, untouched.
 */
// Registered at its first use, not when the module is loaded: should the shell's blur change one day,
// only the blur is lost, not the whole extension.
let RoundedBlur;

function roundedBlurClass() {
    if (RoundedBlur === undefined) {
        try {
            RoundedBlur = registerRoundedBlur();
        } catch (error) {
            RoundedBlur = null;
            throw error;
        }
    }
    return RoundedBlur;
}

function registerRoundedBlur() {
    return GObject.registerClass(class LoupioteRoundedBlur extends Shell.BlurEffect {
        // The picture the blur is drawn into, the pipeline that draws it on the screen, and what they
        // were made for.
        _picture = null;
        _pipeline = null;
        _made = '';
        _shown = -1;
        _failed = false;

        // The shell's blur copies the whole rectangle of its actor from the screen as it is. When the shell
        // draws only part of the screen (a clipped redraw), the rest of that rectangle still holds the
        // previous image, window tint and text included, and the blur of it is drawn into the part that
        // changed: a square frame around a menu, ghosts on rows. Having the actor drawn entire before every
        // update gives the blur a fresh screen to copy.
        vfunc_set_actor(actor) {
            if (this._update !== undefined) {
                global.stage.disconnect(this._update);
                this._update = undefined;
            }
            super.vfunc_set_actor(actor);
            if (actor)
                this._update = global.stage.connect('before-update', () => actor.queue_redraw());
        }

        /** The picture the blur is drawn into before the screen; null before the first one. */
        get picture() {
            return this._picture;
        }

        vfunc_paint_node(node, paintContext, flags) {
            const actor = this.get_actor();
            const [width, height] = actor.get_size();
            if (!this._outlined(actor, width, height, paintContext)) {
                // Without a picture to draw into: the shell's blur as it is, on the whole rectangle.
                super.vfunc_paint_node(node, paintContext, flags);
                return;
            }
            const layer = Clutter.LayerNode.new_to_framebuffer(this._picture, this._pipeline);
            layer.add_rectangle(new Clutter.ActorBox({x1: 0, y1: 0, x2: width, y2: height}));
            // The shell adds the blur, then the actor: the blur goes into the picture, and the actor
            // is stopped there (see BlurEnd) to be drawn on the screen, over the outlined blur.
            super.vfunc_paint_node(layer, paintContext, flags);
            node.add_child(layer);
            node.add_child(Clutter.ActorNode.new(actor, -1));
        }

        // Whether the picture and the pipeline are ready for the actor as it is now. This runs while
        // the screen is drawn: a failure is reported once, and the blur stays the shell's.
        _outlined(actor, width, height, paintContext) {
            if (this._failed)
                return false;
            try {
                if (!this._prepare(actor, width, height, paintContext))
                    return false;
                this._follow(actor);
                return true;
            } catch (error) {
                this._failed = true;
                console.error(`[Loupiote] outlining the blur failed: ${error.message}`);
                return false;
            }
        }

        // The shell's blur of what is behind ignores the opacity of its actor (it draws at full
        // strength). Drawn on the screen from the picture, it follows it instead, so that the blur and
        // the window fade in and out together (premultiplied: the same value on every channel).
        _follow(actor) {
            const shown = actor.get_paint_opacity();
            if (shown === this._shown)
                return;
            this._pipeline.set_color(new Cogl.Color({red: shown, green: shown, blue: shown, alpha: shown}));
            this._shown = shown;
        }

        // Makes the picture and the pipeline for the actor as it is now; false when it cannot be done.
        _prepare(actor, width, height, paintContext) {
            const scale = actor.get_resource_scale();
            const [pixelWidth, pixelHeight] = [Math.ceil(width * scale), Math.ceil(height * scale)];
            if (this.radius <= 0 || pixelWidth < 1 || pixelHeight < 1)
                return false;
            const theme = actor instanceof St.Widget ? actor.get_theme_node() : null;
            const radii = CORNERS.map(corner => (theme?.get_border_radius(corner) ?? 0) * scale);
            const made = [width, height, pixelWidth, pixelHeight, ...radii].join(' ');
            if (made === this._made)
                return true;

            const context = paintContext.get_framebuffer().get_context();
            if (this._pipeline === null) {
                this._pipeline = Cogl.Pipeline.new(context);
                this._pipeline.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
                this._pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
                this._pipeline.add_snippet(Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, OUTLINE_DECLARATIONS, OUTLINE_CODE));
            }
            if (this._picture?.get_width() !== pixelWidth || this._picture.get_height() !== pixelHeight) {
                const texture = Cogl.Texture2D.new_with_size(context, pixelWidth, pixelHeight);
                this._picture = Cogl.Offscreen.new_with_texture(texture);
                this._pipeline.set_layer_texture(0, texture);
            }
            // The actor's own coordinates, from its top left corner, fill the picture.
            const projection = new Graphene.Matrix();
            projection.init_translate(new Graphene.Point3D({x: -width / 2, y: -height / 2, z: 0}));
            projection.scale(2 / width, -2 / height, 1);
            this._picture.set_projection_matrix(projection);
            this._pipeline.set_uniform_float(this._pipeline.get_uniform_location('loupiote_size'), 2, 1, [pixelWidth, pixelHeight]);
            this._pipeline.set_uniform_float(this._pipeline.get_uniform_location('loupiote_radii'), 4, 1, radii);
            this._made = made;
            return true;
        }
    });
}

/**
 * Goes after a RoundedBlur on the same actor: the actor is not drawn into the blur's picture, only
 * on the screen.
 */
const BlurEnd = GObject.registerClass(class LoupioteBlurEnd extends Clutter.Effect {
    _blur;

    constructor(blur) {
        super();
        this._blur = blur;
    }

    vfunc_paint_node(node, paintContext, _flags) {
        if (paintContext.get_framebuffer() !== this._blur.picture)
            node.add_child(Clutter.ActorNode.new(this.get_actor(), -1));
    }
});

/**
 * Draws an actor's background (the one its stylesheet gives it) at an opacity, in percent. At 100
 * the actor is left to its stylesheet. Below, its drop shadow is drawn outside its outline only:
 * the stylesheet's own shows through a background that lets things through.
 */
export function setBackgroundOpacity(actor, opacity) {
    // The stylesheet's colour and shadow are read without any opacity or style set before.
    actor.set_style(null);
    actor.ensure_style();
    const css = backgroundWithAlpha(actor.get_theme_node().get_background_color(), opacity);
    if (css === null) {
        setOutsideShadow(actor, null);
        return;
    }
    const shadow = boxShadowOf(actor);
    actor.set_style(`background-color: ${css};${shadow ? ' box-shadow: none;' : ''}`);
    setOutsideShadow(actor, shadow);
}

/**
 * Blurs what is behind an actor (the shell's own blur, as on the lock screen), inside its rounded
 * outline, by a radius in pixels, or stops with 0.
 */
export function setBackgroundBlur(actor, radius) {
    const effect = actor.get_effect(BLUR_NAME);
    if (radius > 0 && !effect) {
        // Unavailable (said once, when it failed to register): the window is drawn without it.
        const Blur = roundedBlurClass();
        if (!Blur)
            return;
        const blur = new Blur({
            mode: Shell.BlurMode.BACKGROUND,
            radius,
            brightness: 1,
        });
        actor.add_effect_with_name(BLUR_NAME, blur);
        actor.add_effect_with_name(BLUR_END_NAME, new BlurEnd(blur));
    } else if (radius > 0) {
        effect.radius = radius;
    } else if (effect) {
        actor.remove_effect_by_name(BLUR_END_NAME);
        actor.remove_effect(effect);
    }
}

/** Whether an actor's background is blurred now. */
export function hasBackgroundBlur(actor) {
    return actor.get_effect(BLUR_NAME) !== null;
}
