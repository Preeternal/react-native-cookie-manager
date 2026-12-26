import ts from 'typescript';

export function hasFlag(symbol, flag) {
  // TypeScript SymbolFlags are a bit mask.
  return Boolean(symbol.flags & flag); // eslint-disable-line no-bitwise
}

export function moduleExports(program, path) {
  const checker = program.getTypeChecker();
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
