import { builtinModules } from 'node:module';
import ts from 'typescript';
import { lineOf, walk } from '../lib/ast.ts';
import { srcFiles } from '../lib/context.ts';
import { importsOf, isBareSpecifier, packageName } from '../lib/imports.ts';
import type { Check, CheckContext, Finding } from '../types.ts';

// ADR-001: Node built-ins only at runtime; erasable TypeScript only.

const BUILTINS = new Set(builtinModules);

export const deps: Check = {
  id: 'deps',
  rule: 'ADR-001',
  run(ctx: CheckContext): Finding[] {
    const out: Finding[] = [];
    if (ctx.app.exists('package.json')) {
      const text = ctx.app.read('package.json');
      let pkg: Record<string, unknown> | undefined;
      try {
        pkg = JSON.parse(text) as Record<string, unknown>;
      } catch {
        out.push({ file: 'package.json', line: 1, message: 'package.json is not valid JSON (ADR-001).' });
      }
      for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies', 'bundledDependencies']) {
        const deps = pkg?.[field];
        const names = Array.isArray(deps) ? deps.map(String) : Object.keys((deps as Record<string, string> | undefined) ?? {});
        for (const name of names) {
          const idx = text.indexOf(`"${name}"`, Math.max(0, text.indexOf(`"${field}"`)));
          const line = idx < 0 ? 1 : text.slice(0, idx).split('\n').length;
          out.push({ file: 'package.json', line, message: `Runtime dependency ${name} in ${field}. The service uses Node built-ins only (node:http, node:sqlite, node:test); remove the package and use the built-in (ADR-001).` });
        }
      }
    }
    for (const rel of srcFiles(ctx.app)) {
      const sf = ctx.app.sourceFile(rel);
      for (const imp of importsOf(sf)) {
        if (!isBareSpecifier(imp.specifier)) continue;
        if (BUILTINS.has(imp.specifier) || BUILTINS.has(packageName(imp.specifier))) continue;
        out.push({ file: rel, line: lineOf(imp.node), message: `Imports npm package ${packageName(imp.specifier)}. Only Node built-ins (node:*) are allowed at runtime (ADR-001).` });
      }
    }
    // Erasable syntax only (Node type stripping): no enum, namespace, parameter properties.
    for (const rel of [...srcFiles(ctx.app), ...ctx.app.list('test', '.ts')]) {
      walk(ctx.app.sourceFile(rel), (n) => {
        const declared = ts.canHaveModifiers(n) && ts.getModifiers(n)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword);
        if (ts.isEnumDeclaration(n) && !declared) {
          out.push({ file: rel, line: lineOf(n), message: `enum ${n.name.text} is not erasable syntax and breaks Node type stripping. Use a union of string literals or a const object (ADR-001).` });
        } else if (ts.isModuleDeclaration(n) && !declared && !(n.flags & ts.NodeFlags.GlobalAugmentation) && ts.isIdentifier(n.name)) {
          out.push({ file: rel, line: lineOf(n), message: `namespace ${n.name.text} is not erasable syntax. Use ES modules (ADR-001).` });
          return false;
        } else if (ts.isParameter(n) && ts.isConstructorDeclaration(n.parent) && ts.getModifiers(n)?.some((m) => [ts.SyntaxKind.PublicKeyword, ts.SyntaxKind.PrivateKeyword, ts.SyntaxKind.ProtectedKeyword, ts.SyntaxKind.ReadonlyKeyword].includes(m.kind))) {
          out.push({ file: rel, line: lineOf(n), message: 'Constructor parameter property is not erasable syntax. Declare the field and assign it in the constructor (ADR-001).' });
        } else if (ts.isImportEqualsDeclaration(n) || ts.isExportAssignment(n) && n.isExportEquals) {
          out.push({ file: rel, line: lineOf(n), message: '`import x = require()` / `export =` is not erasable syntax. Use ES import/export (ADR-001).' });
        }
      });
    }
    return out;
  },
};
