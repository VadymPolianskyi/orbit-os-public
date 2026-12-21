// Finds UI text that was typed straight into the code instead of going through t().
// SHARED FILE: identical in every app (src/i18n/hardcodedText.ts). Used by i18n.test.ts.
//
// Flags, in .tsx/.ts under src/ (tests and src/i18n/ excepted):
//   - JSX text with a letter in it:            <p>Saved</p>
//   - text attributes given a literal:         placeholder="Search"  title={'Delete'}
//   - literals shown as JSX children:          {busy ? 'Saving…' : 'Save'}
//   - text-like object properties:             { label: 'Dashboard' }
//   - alert/confirm/prompt/toast arguments:    confirm('Delete this?')
//   - any other sentence-like literal:         return 'Not started yet'
// Silence a deliberate one with an `i18n-ignore` comment on its line or the line before,
// a whole file with `i18n-ignore-file` (seed data, say), or list the exact text in
// src/i18n/allowlist.ts (brand names, units).
import ts from 'typescript';

const TEXT_ATTRS = new Set([
  'placeholder', 'title', 'alt', 'aria-label', 'aria-description', 'label', 'description',
  'subtitle', 'hint', 'tooltip', 'message', 'emptyText', 'heading', 'confirmLabel', 'cancelLabel',
  'caption', 'text', 'helperText', 'helper', 'name-label',
]);
const TEXT_PROPS = new Set([
  'label', 'title', 'description', 'placeholder', 'subtitle', 'hint', 'tooltip', 'message',
  'emptyText', 'heading', 'confirmLabel', 'cancelLabel', 'caption', 'text', 'helper', 'helperText',
  'shortLabel', 'longLabel', 'detail', 'body', 'cta', 'empty', 'question', 'summary', 'tip', 'note',
]);
const TEXT_CALLS = new Set(['alert', 'confirm', 'prompt', 'toast', 'notify', 'showToast', 'withUndo']);
const NON_TEXT_CALLS = new Set([
  'log', 'warn', 'error', 'info', 'debug', 'trace', 'require', 'getItem', 'setItem', 'removeItem',
  'querySelector', 'querySelectorAll', 'getElementById', 'addEventListener', 'removeEventListener',
  'matchMedia', 'fetch', 'get', 'set', 'has', 'delete', 'startsWith', 'endsWith', 'includes',
  'split', 'replace', 'replaceAll', 'indexOf', 'join', 'test', 'match', 'padStart', 'padEnd', 'Error',
  'TypeError', 'RangeError', 'createElement', 'setAttribute', 'getAttribute', 'postMessage', 'open',
  'describe', 'it', 'expect', 'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString',
  'DateTimeFormat', 'NumberFormat', 'RegExp', 'Date', 'parse', 'format', 'navigate', 't', 'ct',
]);
const NON_TEXT_ATTRS = new Set([
  'className', 'class', 'style', 'id', 'key', 'href', 'src', 'type', 'name', 'role', 'to', 'path',
  'd', 'fill', 'stroke', 'viewBox', 'dataKey', 'nameKey', 'stackId', 'xAxisId', 'yAxisId',
  'autoComplete', 'inputMode', 'pattern', 'accept', 'target', 'rel', 'htmlFor', 'value', 'defaultValue',
  'method', 'action', 'lang', 'dir', 'form', 'list', 'step', 'min', 'max', 'orientation', 'layout',
  'position', 'anchor', 'variant', 'size', 'color', 'icon', 'testId', 'data-testid', 'enterKeyHint',
]);

export interface Finding {
  file: string;
  line: number;
  text: string;
  why: string;
}

const LETTER = /\p{L}/u;
const PT_LETTER = /[À-ÿ]/;

/** Looks like words a person reads (not a key, id, CSS class, URL or format). */
function looksLikeText(s: string): boolean {
  const v = s.trim();
  if (!LETTER.test(v)) return false;
  if (/^(https?:|mailto:|\/|#|\.|data:)/.test(v)) return false;
  if (/^[\w-]+(\.[\w-]+)+$/.test(v) && !/\s/.test(v)) return false; // dotted keys, files
  if (/^[a-z][a-zA-Z0-9]*$/.test(v)) return false; // camelCase / lowercase identifiers
  if (/^[a-z0-9]+([-_:][a-z0-9]+)+$/.test(v)) return false; // kebab/snake ids
  if (/^[A-Z0-9_]+$/.test(v) && v.length > 1 && v.includes('_')) return false; // CONSTANTS
  if (/^(yyyy|dd|MM|HH|mm|ss|[ydMHhmsaEo\s:./,-])+$/.test(v)) return false; // date formats
  if (/^[MLCZHVQASTmlchvqazst0-9\s,.-]+$/.test(v) && /\d|^\s*[MLCZ]/.test(v)) return false; // SVG paths
  const tokens = v.split(/\s+/);
  if (tokens.every((w) => /^[a-z!@:[-][\w:/[\]().%!#&>*~=,'"+@-]*$/.test(w)) && tokens.some((w) => /[-:[]/.test(w))) return false; // CSS classes
  return true;
}

/** A literal anywhere that is clearly a sentence or label: two+ words, or Portuguese. */
function looksLikeSentence(s: string): boolean {
  const v = s.trim();
  if (!looksLikeText(v)) return false;
  if (/[{}();=<>]|=>|\$\{/.test(v)) return false; // code / CSS / templates
  const words = v.split(/\s+/).filter((w) => LETTER.test(w));
  if (PT_LETTER.test(v) && words.length >= 1) return true;
  return words.length >= 2 && /^[\p{Lu}]/u.test(v);
}

function calleeName(expr: ts.Expression): string {
  if (ts.isIdentifier(expr)) return expr.text;
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
  return '';
}

function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' ');
  return null;
}

/** Literals a JSX expression can evaluate to: `a ? 'x' : 'y'`, `a ?? 'x'`, `(... 'x')`. */
function leafLiterals(node: ts.Node, out: ts.Node[] = []): ts.Node[] {
  if (literalText(node) !== null) out.push(node);
  else if (ts.isParenthesizedExpression(node)) leafLiterals(node.expression, out);
  else if (ts.isConditionalExpression(node)) {
    leafLiterals(node.whenTrue, out);
    leafLiterals(node.whenFalse, out);
  } else if (ts.isBinaryExpression(node) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.PlusToken].includes(node.operatorToken.kind)) {
    leafLiterals(node.left, out);
    leafLiterals(node.right, out);
  }
  return out;
}

export function findHardcodedText(source: string, file: string, allow: ReadonlySet<string> = new Set()): Finding[] {
  if (source.includes('i18n-ignore-file')) return [];
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = source.split('\n');
  const findings: Finding[] = [];
  const seen = new Set<ts.Node>();

  function ignored(node: ts.Node): boolean {
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
    return /i18n-ignore/.test(lines[line] ?? '') || /i18n-ignore/.test(lines[line - 1] ?? '');
  }
  function report(node: ts.Node, text: string, why: string) {
    if (seen.has(node)) return;
    seen.add(node);
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean || allow.has(clean) || ignored(node)) return;
    findings.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, text: clean, why });
  }
  function checkLiteral(node: ts.Node, why: string, strict = false) {
    const text = literalText(node);
    if (text === null) return;
    if (strict ? looksLikeText(text) : looksLikeSentence(text)) report(node, text, why);
  }

  function visit(node: ts.Node) {
    // Type positions, imports and enum-like unions never reach the screen.
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node) || ts.isLiteralTypeNode(node)) return;

    if (ts.isJsxText(node)) {
      if (LETTER.test(node.text)) report(node, node.text, 'JSX text');
    } else if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(sf);
      // Event handlers are code: look inside them (toasts, confirms), but not at the attribute itself.
      if (/^on[A-Z]/.test(name)) {
        ts.forEachChild(node, visit);
        return;
      }
      if (NON_TEXT_ATTRS.has(name) || name.startsWith('data-')) return;
      const init = node.initializer;
      if (init && TEXT_ATTRS.has(name)) {
        if (ts.isStringLiteral(init)) checkLiteral(init, `${name}=`, true);
        else if (ts.isJsxExpression(init) && init.expression) leafLiterals(init.expression).forEach((l) => checkLiteral(l, `${name}=`, true));
      }
    } else if (ts.isJsxExpression(node) && node.expression && node.parent && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      leafLiterals(node.expression).forEach((l) => checkLiteral(l, 'JSX child', true));
    } else if (ts.isPropertyAssignment(node)) {
      const key = ts.isIdentifier(node.name) || ts.isStringLiteral(node.name) ? node.name.text : '';
      if (TEXT_PROPS.has(key)) leafLiterals(node.initializer).forEach((l) => checkLiteral(l, `${key}:`, true));
    } else if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const name = calleeName(node.expression);
      if (NON_TEXT_CALLS.has(name)) {
        // console.log('Loaded …'), new Error('…'), t('a.b'): not shown as UI text here.
        node.arguments?.forEach((a) => {
          if (literalText(a) !== null) seen.add(a);
        });
      } else if (TEXT_CALLS.has(name) || (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'toast')) {
        node.arguments?.forEach((a) => leafLiterals(a).forEach((l) => checkLiteral(l, `${name}()`, true)));
      }
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
      const parent = node.parent;
      const isKey = parent && (ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)) && parent.name === node;
      const inElementAccess = parent && ts.isElementAccessExpression(parent);
      const inCase = parent && ts.isCaseClause(parent);
      const inCompare = parent && ts.isBinaryExpression(parent) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(parent.operatorToken.kind);
      if (!isKey && !inElementAccess && !inCase && !inCompare && !seen.has(node)) checkLiteral(node, 'sentence');
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return findings;
}
