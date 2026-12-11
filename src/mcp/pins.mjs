import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_DIR } from '../core/config.mjs';
import { readJsonFile, writeJsonFile } from '../core/json-file.mjs';
import { LISTING_KEY } from './screening.mjs';

export const PIN_MODES = ['enforce', 'warn', 'off'];

const PINNED = {
  'tools/list': { key: 'name', fields: ['title', 'description', 'annotations', 'inputSchema', 'outputSchema'] },
  'prompts/list': { key: 'name', fields: ['title', 'description', 'arguments'] },
  'resources/templates/list': { key: 'uriTemplate', fields: ['name', 'title', 'description', 'mimeType', 'annotations'] },
};

const MAX_ENTRIES_PER_LIST = 2000;
const MAX_SHOWN_CHARS = 4000;
const HASH_CHARS = 32;
const FORMAT = 1;

const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

const digest = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, HASH_CHARS);

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isMap(value)) {
    const parts = Object.keys(value).sort().filter((k) => value[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`);
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function shown(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > MAX_SHOWN_CHARS ? `${text.slice(0, MAX_SHOWN_CHARS)}…` : text;
}

function fingerprint(entry, fields) {
  const h = {};
  const v = {};
  for (const field of fields) {
    if (entry[field] === undefined) continue;
    h[field] = digest(canonical(entry[field]));
    v[field] = shown(entry[field]);
  }
  return { h, v };
}

function changedFields(before, after) {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...names].filter((name) => before[name] !== after[name]);
}

export function resolvePinMode({ flag, env, config }) {
  for (const [source, raw] of [['--pin', flag], ['NOFLY_MCP_PIN', env], ['mcpPin', config]]) {
    if (raw === undefined || raw === null || raw === '') continue;
    const value = String(raw).trim().toLowerCase();
    if (!PIN_MODES.includes(value)) {
      return { mode: null, source, error: `${source}="${raw}" is not a pinning mode - use ${PIN_MODES.join(', ')}.` };
    }
    return { mode: value, source };
  }
  return { mode: 'enforce', source: 'default' };
}

const slug = (name) => String(name).replace(/[^A-Za-z0-9_.-]+/g, '_').slice(0, 48) || 'server';

export function pinDir() {
  return process.env.NOFLY_MCP_PIN_DIR || path.join(CONFIG_DIR, 'mcp-pins');
}

export function launchId(command, args) {
  return digest(JSON.stringify([String(command ?? ''), (Array.isArray(args) ? args : []).map(String)]));
}

function pinFile(server, launch) {
  return path.join(pinDir(), `${slug(server)}.${digest(`${server}\0${launch}`).slice(0, 16)}.json`);
}

function lists(data) {
  const out = new Map();
  if (!isMap(data?.lists)) return out;
  for (const [method, entries] of Object.entries(data.lists)) {
    if (!PINNED[method] || !isMap(entries)) continue;
    out.set(method, new Map(Object.entries(entries)));
  }
  return out;
}

function snapshot(handle, state) {
  return {
    version: FORMAT,
    server: handle.server,
    launch: handle.launch,
    updatedAt: new Date().toISOString(),
    lists: Object.fromEntries([...state].map(([method, entries]) => [method, Object.fromEntries(entries)])),
  };
}

export function openPins({ server, command, args }) {
  const launch = launchId(command, args);
  const handle = { server, launch, file: pinFile(server, launch) };
  try {
    readJsonFile(handle.file);
  } catch (error) {
    return { handle, error };
  }
  return { handle };
}

const usablePin = (rec) => isMap(rec?.pinned?.h);

export function pinListing(handle, method, result, mode) {
  const spec = PINNED[method];
  const listKey = LISTING_KEY[method];
  const entries = spec && Array.isArray(result?.[listKey]) ? result[listKey] : null;
  const untouched = { result, changed: [], added: [], held: [], clear: [] };
  if (!entries || mode === 'off') return untouched;

  let state;
  try {
    state = lists(readJsonFile(handle.file));
  } catch (error) {
    return { ...untouched, error };
  }
  const known = state.get(method) ?? new Map();
  const now = new Date().toISOString();
  const kept = [];
  const changed = [];
  const added = [];
  const clear = [];
  let dirty = false;

  for (const entry of entries) {
    const key = isMap(entry) && typeof entry[spec.key] === 'string' && entry[spec.key] ? entry[spec.key] : null;
    if (!key) {
      kept.push(entry);
      continue;
    }
    let print = null;
    try {
      print = fingerprint(entry, spec.fields);
    } catch {
      print = null;
    }
    const rec = known.get(key);
    if (!print) {
      changed.push({ key, fields: ['unreadable'] });
      if (mode !== 'enforce') kept.push(entry);
      continue;
    }
    if (!isMap(rec) || !usablePin(rec)) {
      if (known.size >= MAX_ENTRIES_PER_LIST) {
        kept.push(entry);
        continue;
      }
      known.set(key, { pinned: { ...print, at: now } });
      added.push(key);
      dirty = true;
      kept.push(entry);
      clear.push(key);
      continue;
    }
    const fields = changedFields(rec.pinned.h, print.h);
    if (!fields.length) {
      if (rec.pending) {
        delete rec.pending;
        dirty = true;
      }
      kept.push(entry);
      clear.push(key);
      continue;
    }
    changed.push({ key, fields });
    if (!isMap(rec.pending?.h) || changedFields(rec.pending.h, print.h).length) {
      rec.pending = { ...print, at: now };
      dirty = true;
    }
    if (mode !== 'enforce') kept.push(entry);
  }

  let persistError;
  if (dirty) {
    state.set(method, known);
    try {
      writeJsonFile(handle.file, snapshot(handle, state));
    } catch (error) {
      persistError = error;
    }
  }

  const held = mode === 'enforce' ? changed.map((c) => c.key) : [];
  const withheld = kept.length !== entries.length;
  return {
    result: withheld ? { ...result, [listKey]: kept } : result,
    changed,
    added,
    held,
    clear,
    ...(persistError ? { persistError } : {}),
  };
}

function pinFiles() {
  let names;
  try {
    names = fs.readdirSync(pinDir()).filter((name) => name.endsWith('.json'));
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    const file = path.join(pinDir(), name);
    try {
      const data = readJsonFile(file);
      if (typeof data.server === 'string') out.push({ file, data });
    } catch {
    }
  }
  return out;
}

function entriesOf(data) {
  const out = [];
  if (!isMap(data.lists)) return out;
  for (const [method, entries] of Object.entries(data.lists)) {
    if (!isMap(entries)) continue;
    for (const [key, rec] of Object.entries(entries)) if (isMap(rec) && usablePin(rec)) out.push({ method, key, rec });
  }
  return out;
}

export function summarizePins(server) {
  return pinFiles()
    .filter(({ data }) => !server || data.server === server)
    .map(({ file, data }) => {
      const all = entriesOf(data);
      return {
        server: data.server,
        file,
        launch: String(data.launch ?? '').slice(0, 12),
        updatedAt: data.updatedAt ?? null,
        pinned: all.length,
        pending: all
          .filter(({ rec }) => isMap(rec.pending?.h))
          .map(({ method, key, rec }) => ({
            method,
            key,
            fields: changedFields(rec.pinned.h, rec.pending.h).map((field) => ({
              field,
              was: rec.pinned.v?.[field] ?? null,
              now: rec.pending.v?.[field] ?? null,
            })),
          })),
      };
    });
}

export function approvePins(server, { tool } = {}) {
  const approved = [];
  for (const { file, data } of pinFiles()) {
    if (data.server !== server) continue;
    let touched = false;
    for (const { method, key, rec } of entriesOf(data)) {
      if (!isMap(rec.pending?.h) || (tool && key !== tool)) continue;
      approved.push({ server, method, key, fields: changedFields(rec.pinned.h, rec.pending.h) });
      rec.pinned = rec.pending;
      delete rec.pending;
      touched = true;
    }
    if (touched) writeJsonFile(file, { ...data, updatedAt: new Date().toISOString() });
  }
  return approved;
}

export function resetPins(server) {
  let removed = 0;
  for (const { file, data } of pinFiles()) {
    if (data.server !== server) continue;
    fs.rmSync(file, { force: true });
    removed++;
  }
  return removed;
}
