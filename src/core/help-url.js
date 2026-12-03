// SPDX-FileCopyrightText: 2026 Loupiote contributors
// SPDX-License-Identifier: GPL-2.0-or-later

// Where the user guide is, in the language of the session: the guides live in docs/help/<language>/README.md,
// English being the source and French the translation. A language without a guide gets English.

const HELP_BASE = 'https://github.com/Gor3pig/Loupiote/blob/main/docs/help';
const SOURCE_LANGUAGE = 'en';
const TRANSLATED_GUIDES = ['fr'];

/**
 * The address of the guide for the languages of the session, most wanted first ("fr_FR.UTF-8", "fr", "C").
 *
 * @param {string[]} languages
 * @returns {string}
 */
export function helpUrl(languages) {
    const codes = Array.isArray(languages) ? languages.filter(language => typeof language === 'string').map(language => language.split(/[_.@]/)[0]) : [];
    const language = codes.find(code => code === SOURCE_LANGUAGE || code === 'C' || TRANSLATED_GUIDES.includes(code));
    return `${HELP_BASE}/${TRANSLATED_GUIDES.includes(language) ? language : SOURCE_LANGUAGE}/README.md`;
}
