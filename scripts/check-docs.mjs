import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { hasFlag, moduleExports } from './typescript-api.mjs';

const normalize = (text) =>
  text.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim();
const printer = ts.createPrinter({ removeComments: true });
const shape = (node) =>
  printer.printNode(ts.EmitHint.Unspecified, node, node.getSourceFile());

export function checkDocs(entry, pages) {
  const program = ts.createProgram([entry], {
    strict: true,
    types: [],
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  });
  const checker = program.getTypeChecker();
  const file = program.getSourceFile(entry);
  if (!file) throw new Error('Missing declarations. Run yarn prepare first.');
  const issues = [];
  const sections = new Map();
  for (const [page, text] of Object.entries(pages)) {
    const depth = page === 'errors' ? 2 : 3;
    // Preserve offsets while excluding headings in fenced examples.
    const markdown = text.replace(/^```[^\n]*\n[\s\S]*?^```/gm, (block) =>
      block.replace(/[^\n]/g, ' ')
    );
    const headings = [...markdown.matchAll(/^#{1,3} (.+)$/gm)];
    for (const [index, match] of headings.entries()) {
      const name = match[1];
      if (!match[0].startsWith('#'.repeat(depth) + ' ') || !/^\w+$/.test(name))
        continue;
      const key = page + '#' + name;
      if (sections.has(key)) issues.push('Duplicate ' + key);
      sections.set(
        key,
        text.slice(match.index + match[0].length, headings[index + 1]?.index)
      );
    }
  }
  const blocks = [];
  function document(page, name, code, verify) {
    const key = page + '#' + name;
    const body = sections.get(key);
    if (!body?.trim()) issues.push('Missing section ' + key);
    else {
      verify(body);
      if (!body.includes('](jsdoc.md#' + name.toLowerCase() + ')'))
        issues.push(key + ' missing link to jsdoc.md#' + name.toLowerCase());
    }
    sections.delete(key);
    blocks.push(
      '## ' +
        name +
        '\n\n[Reference](' +
        page +
        '.md#' +
        name.toLowerCase() +
        ')\n\n```typescript\n' +
        code +
        '\n```'
    );
  }
  function callable(page, name, symbol) {
    const signatures = checker.getTypeOfSymbol(symbol).getCallSignatures();
    if (!signatures.length) {
      issues.push('Unsupported public value ' + name);
      return;
    }
    const printed = signatures.map((sig, index) => {
      const decl = sig.getDeclaration();
      // Inline function properties carry JSDoc on the property. An overloaded
      // callable carries independent comments on each call signature.
      const node =
        decl && ts.isCallSignatureDeclaration(decl)
          ? decl
          : symbol.declarations[0];
      const doc = ts.getJSDocCommentsAndTags(node).find(ts.isJSDoc);
      const tags = doc?.tags ?? [];
      const tag = (kind) => tags.find((t) => t.tagName.text === kind);
      const label = name + ' overload ' + (index + 1);
      if (!doc?.comment && !tag('deprecated')?.comment)
        issues.push(label + ' missing JSDoc description');
      if (!tag('deprecated') || index === 0) {
        const params = tags.filter(ts.isJSDocParameterTag);
        if (
          params.some((t) => !t.comment) ||
          params.map((t) => t.name.getText()).join() !==
            sig.parameters.map((p) => p.name).join()
        )
          issues.push(label + ' stale or missing @param');
        if (!tag('returns')?.comment) issues.push(label + ' missing @returns');
      }
      const signature =
        name +
        checker.signatureToString(sig, file, ts.TypeFormatFlags.NoTruncation);
      const comment = doc?.getText().replace(/\n {4}/g, '\n') ?? '';
      return {
        signature,
        deprecated: Boolean(tag('deprecated')),
        code: comment + '\n' + signature,
      };
    });
    document(page, name, printed.map((p) => p.code).join('\n\n'), (body) => {
      const first = printed[0];
      const signature = body.match(
        /^`([\w$]+\(.*)`$|^```text\n([\s\S]*?)\n```/m
      );
      if (
        normalize(signature?.[1] ?? signature?.[2] ?? '') !==
        normalize(first.signature)
      )
        issues.push(name + ' expected ' + first.signature);
      if (first.deprecated !== /\bdeprecated\b/i.test(body))
        issues.push(name + ' deprecated status mismatch');
    });
  }
  function type(name, symbol) {
    const decl = symbol.declarations[0];
    if (!decl.jsDoc?.[0]?.comment)
      issues.push(name + ' missing JSDoc description');
    const fields = new Set();
    function visit(node) {
      if (ts.isPropertySignature(node)) {
        const field = node.name.getText();
        fields.add(field);
        if (
          node.type?.kind !== ts.SyntaxKind.NeverKeyword &&
          !node.jsDoc?.[0]?.comment &&
          !ts.getJSDocDeprecatedTag(node)?.comment
        )
          issues.push(name + '.' + field + ' missing JSDoc');
      }
      ts.forEachChild(node, visit);
    }
    visit(decl);
    // Include local helpers such as CopyRoutes so the displayed shape is complete.
    const helpers = new Set();
    function collect(node) {
      if (ts.isTypeReferenceNode(node)) {
        const target = checker.getSymbolAtLocation(node.typeName)
          ?.declarations?.[0];
        if (
          target &&
          ts.isTypeAliasDeclaration(target) &&
          target.getSourceFile() === decl.getSourceFile() &&
          !target.modifiers?.some(
            (m) => m.kind === ts.SyntaxKind.ExportKeyword
          ) &&
          !helpers.has(target)
        ) {
          helpers.add(target);
          visit(target);
          collect(target);
        }
      }
      ts.forEachChild(node, collect);
    }
    collect(decl);
    const declarationText = [...helpers, decl]
      .map((d) => d.getFullText().trim())
      .join('\n\n');
    document('types', name, declarationText, (body) => {
      const snippet = body.match(/^```ts\ntype ([\s\S]*?)\n```/m);
      if (
        !snippet &&
        ![
          'Cookie',
          'CookieCopyOptions',
          'IOSCookieCopyOptions',
          'AndroidCookieCopyOptions',
        ].includes(name)
      )
        issues.push(name + ' missing type declaration');
      if (snippet) {
        const sample = ts.createSourceFile(
          'sample.ts',
          'type ' + snippet[1],
          ts.ScriptTarget.Latest,
          true
        );
        const alias = sample.statements[0];
        if (
          sample.parseDiagnostics.length ||
          !ts.isTypeAliasDeclaration(alias) ||
          alias.name.text !== name ||
          !ts.isTypeAliasDeclaration(decl) ||
          shape(alias.type) !== shape(decl.type)
        )
          issues.push(name + ' stale type declaration');
      }
      const rows = [...body.matchAll(/^\| `(\w+)` \|/gm)].map(
        (match) => match[1]
      );
      for (const field of fields) {
        if (
          rows.length
            ? !rows.includes(field)
            : !new RegExp('\\b' + field + '\\b').test(body)
        )
          issues.push(name + ' missing field ' + field);
      }
      for (const row of rows)
        if (!fields.has(row)) issues.push(name + ' unknown field ' + row);
      if (
        ['Cookie', 'CookieFilter', 'CookieCopyOptions'].includes(name) &&
        !rows.length
      )
        issues.push(name + ' missing field table');
      if (name === 'CookieManagerErrorCode') {
        const codes = checker.getDeclaredTypeOfSymbol(symbol);
        const documented = new Set(
          [...pages.errors.matchAll(/^\|\s+`(\w+)`\s+\|/gm)].map(
            (match) => match[1]
          )
        );
        for (const code of codes.isUnion() ? codes.types : [codes]) {
          if (!documented.delete(code.value))
            issues.push('Missing error code ' + code.value);
        }
        for (const code of documented)
          issues.push('Unknown error code ' + code);
      }
    });
  }
  for (const [name, symbol] of moduleExports(program, entry)) {
    if (name === 'default') {
      for (const method of checker.getTypeOfSymbol(symbol).getProperties())
        callable('methods', method.name, method);
    } else if (hasFlag(symbol, ts.SymbolFlags.Type)) type(name, symbol);
    else
      callable(
        name === 'isCookieManagerError' ? 'errors' : 'methods',
        name,
        symbol
      );
  }
  for (const key of sections.keys())
    if (!key.startsWith('errors#') || key === 'errors#isCookieManagerError')
      issues.push('Unknown section ' + key);
  const output =
    [
      '# Published TypeScript documentation',
      'Generated by `yarn docs:sync` from the package declarations. See the [guides](../README.md) for usage examples.',
      ...blocks.sort(),
    ].join('\n\n') + '\n';
  return { issues, output };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const read = (path) => readFileSync(path, 'utf8');
  const pages = Object.fromEntries(
    ['methods', 'types', 'errors'].map((page) => [
      page,
      read('docs/api/' + page + '.md'),
    ])
  );
  const { issues, output } = checkDocs(
    JSON.parse(read('package.json')).types,
    pages
  );
  const target = 'docs/api/jsdoc.md';
  if (!issues.length && process.argv.includes('--write'))
    writeFileSync(target, output);
  else if (!existsSync(target) || read(target) !== output)
    issues.push(target + ' is stale. Run yarn docs:sync.');
  if (issues.length) {
    console.error(issues.join('\n'));
    process.exitCode = 1;
  }
}
