import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

function hasFlag(symbol, flag) {
  // TypeScript SymbolFlags are a bit mask.
  return Boolean(symbol.flags & flag); // eslint-disable-line no-bitwise
}

export function checkContract(previous, declarations, runtime) {
  const program = ts.createProgram([previous, declarations, runtime], {
    strict: true,
    allowJs: true,
    noEmit: true,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    customConditions: ['react-native-strict-api'],
    types: [],
  });
  const checker = program.getTypeChecker();
  const issues = [];
  for (const file of program.getSourceFiles()) {
    if (
      program.isSourceFileFromExternalLibrary(file) ||
      program.isSourceFileDefaultLibrary(file)
    )
      continue;
    for (const diagnostic of [
      ...program.getSyntacticDiagnostics(file),
      ...program.getSemanticDiagnostics(file),
    ]) {
      issues.push(
        file.fileName +
          ' ' +
          ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')
      );
    }
  }
  function symbols(path) {
    const file = program.getSourceFile(path);
    const moduleSymbol = file && checker.getSymbolAtLocation(file);
    if (!moduleSymbol) throw new Error('Missing module ' + path);
    return new Map(
      checker
        .getExportsOfModule(moduleSymbol)
        .map((symbol) => [
          symbol.name,
          hasFlag(symbol, ts.SymbolFlags.Alias)
            ? checker.getAliasedSymbol(symbol)
            : symbol,
        ])
    );
  }
  const current = symbols(declarations);
  const js = symbols(runtime);
  for (const [name, symbol] of current) {
    if (!hasFlag(symbol, ts.SymbolFlags.Value)) continue;
    if (!js.has(name)) {
      issues.push('Missing JS export ' + name);
    } else if (name === 'default') {
      const implementation = checker.getTypeOfSymbol(js.get(name));
      for (const prop of checker.getTypeOfSymbol(symbol).getProperties()) {
        if (!implementation.getProperty(prop.name))
          issues.push('Missing JS method ' + prop.name);
      }
    }
  }
  for (const [name, before] of symbols(previous)) {
    const after = current.get(name);
    if (!after) {
      issues.push('Removed export ' + name);
      continue;
    }
    if (hasFlag(before, ts.SymbolFlags.Type)) {
      // Consumers can both supply and receive these public types.
      const oldType = checker.getDeclaredTypeOfSymbol(before);
      const newType = checker.getDeclaredTypeOfSymbol(after);
      if (
        !hasFlag(after, ts.SymbolFlags.Type) ||
        oldType
          .getProperties()
          .some(
            (prop) =>
              hasFlag(prop, ts.SymbolFlags.Optional) &&
              !newType.getProperty(prop.name)
          ) ||
        !checker.isTypeAssignableTo(oldType, newType) ||
        !checker.isTypeAssignableTo(newType, oldType)
      ) {
        issues.push('Incompatible type ' + name);
      }
    }
    if (hasFlag(before, ts.SymbolFlags.Value)) {
      const expected = checker.getTypeOfSymbol(before);
      const actual = checker.getTypeOfSymbol(after);
      if (
        !hasFlag(after, ts.SymbolFlags.Value) ||
        !checker.isTypeAssignableTo(actual, expected)
      ) {
        const changed = expected.getProperties().filter((prop) => {
          const next = actual.getProperty(prop.name);
          return (
            !next ||
            !checker.isTypeAssignableTo(
              checker.getTypeOfSymbol(next),
              checker.getTypeOfSymbol(prop)
            )
          );
        });
        issues.push(
          'Incompatible value ' +
            name +
            ' ' +
            changed.map((prop) => prop.name).join(', ')
        );
      }
    }
  }
  return issues;
}

if (import.meta.main) {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const tag = git('tag', '--list', 'v*', '--sort=-version:refname')
    .split('\n')
    .find((value) => /^v\d+\.\d+\.\d+$/.test(value));
  if (!tag) throw new Error('Fetch release tags with git fetch --tags');
  console.log('Checking consumer compatibility with ' + tag);
  const dir = mkdtempSync(resolve('.consumer-'));
  try {
    for (const file of git('ls-tree', '-r', '--name-only', tag, 'src').split(
      '\n'
    )) {
      if (!/\.tsx?$/.test(file) || file.includes('/__tests__/')) continue;
      const target = resolve(dir, file);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, git('show', tag + ':' + file));
    }
    const entry = pkg.exports['.'];
    const issues = checkContract(
      resolve(dir, 'src/index.tsx'),
      resolve(entry.types),
      resolve(entry.default)
    );
    if (issues.length) throw new Error(issues.join('\n'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
