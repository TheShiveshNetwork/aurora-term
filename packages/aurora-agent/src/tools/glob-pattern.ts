import { RE2JS } from 're2js';

/** Compiles a glob with `*`, `**`, `?` and `{a,b}`. Letter case does not matter. */
export function compileGlob(pattern: string): RE2JS {
  let depth = 0;
  const source = pattern.replace(/\*\*\/|\*\*|[\s\S]/g, (token) => {
    switch (token) {
      case '**/':
        return '(?:.*/)?';
      case '**':
        return '.*';
      case '*':
        return '[^/]*';
      case '?':
        return '[^/]';
      case '{':
        depth++;
        return '(?:';
      case '}':
        if (depth === 0) return '\\}';
        depth--;
        return ')';
      case ',':
        return depth > 0 ? '|' : ',';
      default:
        return token.replace(/[\\^$+.()|[\]]/, '\\$&');
    }
  });
  if (depth > 0) throw new Error(`The pattern has a "{" without a "}": ${pattern}`);
  return RE2JS.compile(`^${source}$`, RE2JS.CASE_INSENSITIVE | RE2JS.DOTALL);
}
