import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const READ_FLAGS = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0);
const CHUNK_BYTES = 4 * 1024 * 1024;
const SMALL_LINE_BYTES = 4 * 1024;
const NEWLINE = 10;

const isMissing = (error) => error?.code === 'ENOENT' || error?.code === 'ENOTDIR';

function statOf(file) {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
}

function listFolder(place, budget, since) {
  const listing = { state: 'listed', seen: 0, files: [] };
  const queue = [{ dir: place.dir, level: 0 }];
  while (queue.length) {
    const { dir, level } = queue.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      if (level === 0) return { ...listing, state: isMissing(error) ? 'missing' : 'refused' };
      if (!isMissing(error)) budget.miss('no-access');
      continue;
    }
    for (const entry of entries) {
      if (!budget.takeEntry()) return listing;
      const file = path.join(dir, entry.name);
      const wanted = place.wanted(file, entry.name);
      const target = entry.isSymbolicLink() || (wanted && entry.isFile()) ? statOf(file) : entry;
      if (target?.isDirectory()) {
        if (level < place.depth) queue.push({ dir: file, level: level + 1 });
      } else if (wanted && target?.isFile()) {
        listing.seen += 1;
        if (place.anyAge || target.mtimeMs >= since) listing.files.push({ file, at: target.mtimeMs });
      }
    }
  }
  return listing;
}

export function listTranscripts(places, budget, since) {
  const listings = places.map((place) => listFolder(place, budget, since));
  const listed = listings.filter((l) => l.state === 'listed');
  const refused = listings.some((l) => l.state === 'refused');
  if (!listed.length) return { state: refused ? 'refused' : 'missing', seen: 0, files: [] };
  if (refused) budget.miss('no-access');
  return {
    state: 'listed',
    seen: listed.reduce((n, l) => n + l.seen, 0),
    files: listed.flatMap((l) => l.files).sort((a, b) => b.at - a.at),
  };
}

function withFile(file, budget, use) {
  let fd;
  try {
    fd = fs.openSync(file, READ_FLAGS);
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw new Error('not a regular file');
    return use(fd, st.size);
  } catch {
    budget.miss('file-unread');
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
}

function lineSplitter(budget, onLine) {
  const limit = budget.limits.lineBytes;
  let parts = [];
  let held = 0;
  let dropping = false;
  const hold = (piece) => {
    if (dropping || !piece.length) return;
    held += piece.length;
    if (held > limit) {
      dropping = true;
      parts = [];
      budget.miss('file-unread');
      return;
    }
    parts.push(Buffer.from(piece));
  };
  const finish = (piece) => {
    if (held || dropping || piece.length > limit) {
      hold(piece);
      if (!dropping) onLine(Buffer.concat(parts));
    } else if (piece.length) {
      onLine(piece);
    }
    parts = [];
    held = 0;
    dropping = false;
  };
  return {
    write(chunk) {
      let start = 0;
      for (let end = chunk.indexOf(NEWLINE); end !== -1; end = chunk.indexOf(NEWLINE, start)) {
        finish(chunk.subarray(start, end));
        start = end + 1;
      }
      hold(chunk.subarray(start));
    },
    end: () => finish(Buffer.alloc(0)),
  };
}

function recordParser(budget, markers, onRecord) {
  const wanted = markers.map((m) => Buffer.from(m));
  let broken = false;
  return (line) => {
    if (broken) budget.miss('file-unread');
    broken = false;
    const marked = wanted.some((m) => line.includes(m));
    if (!marked && line.length > SMALL_LINE_BYTES) return;
    let record;
    try {
      record = JSON.parse(line.toString('utf8'));
    } catch {
      broken = marked;
      return;
    }
    if (record && typeof record === 'object') onRecord(record);
  };
}

export function readRecords(file, budget, markers, onRecord) {
  withFile(file, budget, (fd) => {
    const splitter = lineSplitter(budget, recordParser(budget, markers, onRecord));
    const chunk = Buffer.allocUnsafe(CHUNK_BYTES);
    for (let n = fs.readSync(fd, chunk, 0, CHUNK_BYTES, null); n; n = fs.readSync(fd, chunk, 0, CHUNK_BYTES, null)) {
      if (!budget.inTime() || !budget.takeBytes(n)) return;
      splitter.write(chunk.subarray(0, n));
    }
    splitter.end();
  });
}

function readWhole(file, budget) {
  return withFile(file, budget, (fd, size) => {
    if (size > budget.limits.docBytes) {
      budget.miss('file-unread');
      return null;
    }
    return budget.takeBytes(size) ? fs.readFileSync(fd) : null;
  });
}

export function readDocument(file, budget) {
  const raw = readWhole(file, budget);
  if (!raw) return null;
  try {
    const doc = JSON.parse(raw.toString('utf8'));
    return doc && typeof doc === 'object' ? doc : null;
  } catch {
    budget.miss('file-unread');
    return null;
  }
}

export function readPackedRecords(file, budget, markers, onRecord, unpack = zlib.zstdDecompressSync) {
  if (typeof unpack !== 'function') {
    budget.miss('packed');
    return;
  }
  const raw = readWhole(file, budget);
  if (!raw) return;
  let text;
  try {
    text = unpack(raw, { maxOutputLength: budget.limits.docBytes * 4 });
  } catch {
    budget.miss('file-unread');
    return;
  }
  if (!budget.takeBytes(text.length)) return;
  const splitter = lineSplitter(budget, recordParser(budget, markers, onRecord));
  splitter.write(text);
  splitter.end();
}
