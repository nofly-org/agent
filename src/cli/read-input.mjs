import fs from 'node:fs';
import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { readFailure, readRegularText } from '../core/safe-read.mjs';
import { red } from '../core/terminal.mjs';

// One wording for a path that does not exist, in every command (#114).
export function exitMissingPath(shown) {
  console.error(`${red('✗')} No such file or directory: ${shown}`);
  return process.exit(EXIT_USAGE);
}

export function readStdin() {
  const text = fs.readFileSync(0, 'utf8');
  if (!text.trim()) {
    console.error(`${red('✗')} nothing was read from stdin.`);
    return process.exit(EXIT_USAGE);
  }
  return text;
}

export function readInputFile(file, shown = file, maxBytes = undefined) {
  try {
    return readRegularText(file, maxBytes);
  } catch (error) {
    console.error(`${red('✗')} ${shown} could not be read (${readFailure(error)}).`);
    return process.exit(EXIT_USAGE);
  }
}
