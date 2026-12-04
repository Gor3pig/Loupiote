// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

import {BLUR_RADII, DEFAULT_BLUR_STRENGTH, OPACITY_MAX, OPACITY_MIN, backgroundWithAlpha, blurApplies, blurRadius, menuLook, normalizeOpacity, screenBlurRadius} from '../src/core/appearance.js';
import {assertEquals, test} from './harness.js';

const DARK = {red: 42, green: 42, blue: 45, alpha: 255};

test('the opacity goes from 60 to 100 percent', () => {
    assertEquals([OPACITY_MIN, OPACITY_MAX], [60, 100]);
    assertEquals(normalizeOpacity(75), 75);
    assertEquals(normalizeOpacity(60), 60);
    assertEquals(normalizeOpacity(100), 100);
    assertEquals(normalizeOpacity(20), 60, 'never fainter than 60 percent: the text would not read');
    assertEquals(normalizeOpacity(0), 60);
    assertEquals(normalizeOpacity(150), 100);
});

test('an opacity that is not a whole number leaves the background opaque', () => {
    for (const odd of [undefined, null, '75', 75.5, NaN, Infinity, -Infinity, {}])
        assertEquals(normalizeOpacity(odd), 100, String(odd));
});

test('at 100 percent the background is the stylesheet\'s own', () => {
    assertEquals(backgroundWithAlpha(DARK, 100), null);
    assertEquals(backgroundWithAlpha(DARK, 'nonsense'), null);
});

test('below, the same colour is let through by that much', () => {
    assertEquals(backgroundWithAlpha(DARK, 75), 'rgba(42, 42, 45, 0.75)');
    assertEquals(backgroundWithAlpha(DARK, 60), 'rgba(42, 42, 45, 0.6)');
    assertEquals(backgroundWithAlpha(DARK, 10), 'rgba(42, 42, 45, 0.6)', 'clamped');
});

test('a background already see-through in the stylesheet keeps its share', () => {
    assertEquals(backgroundWithAlpha({red: 255, green: 255, blue: 255, alpha: 51}, 50), 'rgba(255, 255, 255, 0.12)');
});

test('the blur only applies when something shows through', () => {
    assertEquals(blurApplies(true, 80), true);
    assertEquals(blurApplies(true, 100), false, 'nothing to blur behind an opaque window');
    assertEquals(blurApplies(false, 80), false);
    assertEquals(blurApplies('yes', 80), false);
    assertEquals(blurApplies(true, 'x'), false);
});

test('the blur has three strengths, medium by default (the lock screen\'s)', () => {
    assertEquals(BLUR_RADII, {light: 15, medium: 30, strong: 40});
    assertEquals(DEFAULT_BLUR_STRENGTH, 'medium');
    assertEquals(blurRadius('light'), 15);
    assertEquals(blurRadius('medium'), 30);
    assertEquals(blurRadius('strong'), 40);
});

test('an unknown strength gives the medium blur, inherited names included', () => {
    for (const odd of ['', 'Strong', 'max', 'toString', '__proto__', 'constructor', undefined, null, 5])
        assertEquals(blurRadius(odd), 30, String(odd));
});

test('the menu of actions is as see-through as the window only when the window is blurred', () => {
    const blurred = {opacity: 70, blur: 18};
    assertEquals(menuLook(true, blurred), blurred);
    const opaque = {opacity: OPACITY_MAX, blur: 0};
    assertEquals(menuLook(true, {opacity: 70, blur: 0}), opaque, 'see-through without blur: the results would read through it');
    assertEquals(menuLook(false, blurred), opaque, 'not asked for');
    assertEquals(menuLook('yes', blurred), opaque, 'only a true setting');
    assertEquals(menuLook(true, null), opaque);
    assertEquals(menuLook(true, undefined), opaque);
});

test('the blur is as wide on a scaled screen: its radius is counted in screen pixels', () => {
    assertEquals(screenBlurRadius(30, 1), 30);
    assertEquals(screenBlurRadius(30, 2), 60);
    assertEquals(screenBlurRadius(15, 1.25), 19, 'rounded to a whole pixel');
    assertEquals(screenBlurRadius(40, 1.5), 60);
});

test('no blur stays none, and a scale that makes no sense counts as 1', () => {
    assertEquals(screenBlurRadius(0, 2), 0);
    assertEquals(screenBlurRadius(-5, 2), 0);
    for (const odd of [0, -1, NaN, Infinity, undefined, null, '2'])
        assertEquals(screenBlurRadius(30, odd), 30, String(odd));
    assertEquals(screenBlurRadius(1, 0.1), 1, 'never rounded down to nothing');
});
