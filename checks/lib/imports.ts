import ts from 'typescript';
import { calleeName, walk } from './ast.ts';

export interface ImportRef {
  specifier: string;
  node: ts.Node;
}

// Every module specifier used by import/export declarations, import() and require().
export function importsOf(sf: ts.SourceFile): ImportRef[] {
  const out: ImportRef[] = [];
  walk(sf, (n) => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      out.push({ specifier: n.moduleSpecifier.text, node: n });
    } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference) && ts.isStringLiteral(n.moduleReference.expression)) {
      out.push({ specifier: n.moduleReference.expression.text, node: n });
    } else if (ts.isCallExpression(n) && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) {
      if (n.expression.kind === ts.SyntaxKind.ImportKeyword || (calleeName(n) === 'require' && ts.isIdentifier(n.expression))) {
        out.push({ specifier: n.arguments[0].text, node: n });
      }
    }
  });
  return out;
}

// 'date-fns/format' -> 'date-fns', '@scope/pkg/x' -> '@scope/pkg'
export function packageName(spec: string): string {
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

export function isBareSpecifier(spec: string): boolean {
  return !spec.startsWith('.') && !spec.startsWith('/') && !spec.startsWith('node:') && !spec.startsWith('file:') && !spec.startsWith('#');
}
