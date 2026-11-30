export const PARSED_LANGUAGES                                         = [
  ['Go', /\.go$/i],
  ['Rust', /\.rs$/i],
  ['Java', /\.java$/i],
  ['C#', /\.cs$/i],
  ['Kotlin', /\.kts?$/i],
  ['Ruby', /\.rb$/i],
  ['PHP', /\.php$/i],
];

export const UNANALYSED_LANGUAGES                                         = [
  ['Swift', /\.swift$/i],
  ['C/C++', /\.(?:c|h|cc|cpp|cxx|hh|hpp|hxx|ino|cu|cuh)$/i],
  ['Objective-C', /\.mm?$/i],
  ['Dart', /\.dart$/i],
  ['Elixir', /\.exs?$/i],
  ['Erlang', /\.[eh]rl$/i],
  ['Scala', /\.(?:scala|sc)$/i],
  ['Groovy', /\.(?:groovy|gvy|gradle)$/i],
  ['Perl', /\.(?:pl|pm)$/i],
  ['Lua', /\.lua$/i],
  ['R', /\.r$/i],
  ['Julia', /\.jl$/i],
  ['Haskell', /\.hs$/i],
  ['OCaml', /\.mli?$/i],
  ['F#', /\.fsx?$/i],
  ['Clojure', /\.clj[sc]?$/i],
  ['Visual Basic', /\.vb$/i],
  ['VBScript', /\.vbs$/i],
  ['AppleScript', /\.applescript$/i],
  ['Zig', /\.zig$/i],
  ['Nim', /\.nim$/i],
];

export function unanalysedLanguageOf(path        )                {
  for (const [name, re] of UNANALYSED_LANGUAGES) if (re.test(path)) return name;
  return null;
}

export function sourceLanguageOf(path        )                {
  for (const [name, re] of PARSED_LANGUAGES) if (re.test(path)) return name;
  return unanalysedLanguageOf(path);
}

export function isBundledSourcePath(path        )          {
  return sourceLanguageOf(path) !== null;
}

const SLASH_COMMENT_RE = /^\s*(?:\/\/(?!go:generate\b)|\/\*|\*(?!\/))/;

const LINE_COMMENT                                         = [
  [/\.(?:rb|php|pl|pm|r|jl|exs?|nim)$/i, /^\s*#(?!!)/],
  [/\.(?:lua|hs)$/i, /^\s*--/],
  [/\.[eh]rl$/i, /^\s*%/],
  [/\.clj[sc]?$/i, /^\s*;/],
  [/\.vbs?$/i, /^\s*(?:'|rem\b)/i],
  [/\.applescript$/i, /^\s*(?:--|#)/],
];

export function isSourceCommentLine(path        , line        )          {
  if (SLASH_COMMENT_RE.test(line)) return true;
  return LINE_COMMENT.some(([ext, re]) => ext.test(path) && re.test(line));
}

const TEST_DIR_RE = /(?:^|\/)(?:tests?|specs?|__tests__|testdata|test-?fixtures|fixtures?|androidTest|testFixtures|integrationTest|[\w.-]+\.(?:Unit|Integration|Functional)?Tests?)\//i;
const TEST_FILE_RE = /_test\.(?:go|rb)$|_spec\.rb$|(?<=[a-z0-9])(?:Tests?|Spec|IT)\.(?:java|kts?|cs|php|scala|groovy)$/;

export function isTestSourcePath(path        )          {
  const p = path.replace(/\\/g, '/');
  return TEST_DIR_RE.test(p) || TEST_FILE_RE.test(p);
}

export function testRegion(path        , text               )                                   {
  if (!text || !/\.rs$/i.test(path)) return null;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length - 1; i++) {
    if (!/^\s*#\[cfg\(test\)\]\s*$/.test(lines[i]) || !/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+\w+\s*\{/.test(lines[i + 1])) continue;
    let depth = 0;
    for (let j = i + 1; j < lines.length; j++) {
      for (const ch of lines[j]) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
      }
      if (depth <= 0) return [i + 1, j + 1];
    }
    return [i + 1, lines.length];
  }
  return null;
}

export function maskSource(path        , text               )                {
  if (!text) return text;
  const tests = testRegion(path, text);
  return text
    .split(/\r?\n/)
    .map((line, i) => ((tests && i + 1 >= tests[0] && i + 1 <= tests[1]) || isSourceCommentLine(path, line) ? '' : line))
    .join('\n');
}

const EXEC_CALL_RE =
  /\bexec\.Command(?:Context)?\s*\(|\bCommand::new\s*\(|\bProcessBuilder\s*\(|\.exec\s*\(|\bProcess\.(?:Start|run|runSync|start)\s*\(|\bProcessStartInfo\b|(?<![\w.>$:])(?:system2?|exec|spawn|popen|shell_exec|passthru|proc_open|pcntl_exec|execv[pe]?|execl[pe]?|callCommand|readProcess|ShellExecute\w*|CreateProcess\w*|WinExec)\s*\(|\bKernel\.(?:system|exec|spawn)\s*\(|\bSystem\.cmd\s*\(|:os\.cmd\s*\(|\bos\.execute\s*\(|["']\s*\.execute\s*\(|\bOpen3\.\w+|\bIO\.popen\b|%x[({[]|\bqx\s*[({[]|\bdo shell script\b|\.(?:Run|Exec)\b|\blaunchPath\b|\bexecutableURL\b|\.arguments\s*=|"\s*\.!{1,2}|\brun\s*\(\s*`/;

const SKILL_REFERENCE_DIR_RE = /(?:^|\/)references?\//i;

export function isSkillReferencePath(path        )          {
  return SKILL_REFERENCE_DIR_RE.test(path.replace(/\\/g, '/'));
}

const BACKTICK_EXEC = /\.(?:rb|php|pl|pm)$/i;

export function executesOnLine(path        , line        )          {
  return EXEC_CALL_RE.test(line) || (BACKTICK_EXEC.test(path) && /`[^`\n]{2,}`/.test(line));
}

