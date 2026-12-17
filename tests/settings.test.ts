import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG_LIST, DEFAULT_DATETIME_FORMAT, DEFAULT_FILENAME_FORMAT, DEFAULT_SETTINGS, fillDefaults } from '../src/constants';

test('every setting key has a default', () => {
    for (const key of CONFIG_LIST) assert.ok(key in DEFAULT_SETTINGS, `missing default: ${key}`);
});

test('debug logging is off by default and every other flag is on', () => {
    assert.equal(DEFAULT_SETTINGS.setting_debug, false);
    for (const key of CONFIG_LIST) {
        if (key === 'setting_debug' || key === 'setting_format_filename' || key === 'setting_format_datetime') continue;
        assert.equal(DEFAULT_SETTINGS[key], true, key);
    }
    assert.equal(DEFAULT_SETTINGS.setting_format_filename, DEFAULT_FILENAME_FORMAT);
    assert.equal(DEFAULT_SETTINGS.setting_format_datetime, DEFAULT_DATETIME_FORMAT);
});

test('fillDefaults never overwrites a stored false', () => {
    const filled = fillDefaults({ setting_enable_threads: false });
    assert.ok(!('setting_enable_threads' in filled));
    assert.equal(Object.keys(filled).length, CONFIG_LIST.length - 1);
});

test('fillDefaults on a fresh install returns every default', () => {
    assert.deepEqual(fillDefaults({}), DEFAULT_SETTINGS);
});

test('fillDefaults on an upgrade adds only the keys that are missing', () => {
    const existing = Object.fromEntries(CONFIG_LIST.filter((k) => k !== 'setting_debug').map((k) => [k, 'kept']));
    assert.deepEqual(fillDefaults(existing), { setting_debug: false });
});
