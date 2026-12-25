type Format = 'text' | 'markdown';

/** Longer tags are not worth it to look for a link in them. */
const MAX_TAG_CHARS = 4000;
const HIDDEN_ELEMENT_ENDS = new Map([
  ['script', /<\/script/gi],
  ['style', /<\/style/gi],
]);

function decodeEntities(text: string): string {
  return (
    text
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
      .replaceAll('&#39;', "'")
      .replaceAll('&nbsp;', ' ')
      // Last, so that `&amp;lt;` becomes `&lt;` and not `<`.
      .replaceAll('&amp;', '&')
  );
}

/** Markdown for a tag. `links` has the targets of the links that are open. */
function renderTag(tag: string, name: string, isClosing: boolean, links: string[]): string {
  if (/^h[1-6]$/.test(name)) return isClosing ? '\n\n' : `\n\n${'#'.repeat(Number(name[1]))} `;
  if (name === 'p') return '\n\n';
  if (name === 'br') return '\n';
  if (name === 'li') return isClosing ? '' : '\n- ';
  if (name !== 'a') return '';
  if (isClosing) {
    const target = links.pop();
    return target ? `](${target})` : '';
  }
  const [, target = ''] = /\shref\s*=\s*["']([^"']*)["']/i.exec(tag.slice(0, MAX_TAG_CHARS)) ?? [];
  links.push(target);
  return target && '[';
}

/** Reads the page once from start to end, as a regex for whole elements can take minutes on a broken page. */
export function htmlToText(html: string, format: Format): string {
  const links: string[] = [];
  let output = '';
  let position = 0;
  while (position < html.length) {
    const start = html.indexOf('<', position);
    const end = start === -1 ? -1 : html.indexOf('>', start);
    if (end === -1) {
      output += html.slice(position);
      break;
    }
    output += html.slice(position, start);
    position = end + 1;

    const [, slash, tagName = ''] = /^<(\/?)([a-z][a-z0-9]*)/i.exec(html.slice(start, start + 20)) ?? [];
    const name = tagName.toLowerCase();
    const hiddenEnd = slash ? undefined : HIDDEN_ELEMENT_ENDS.get(name);
    if (hiddenEnd) {
      hiddenEnd.lastIndex = position;
      position = hiddenEnd.exec(html)?.index ?? html.length;
    } else if (format === 'markdown') {
      output += renderTag(html.slice(start, position), name, slash === '/', links);
    }
  }
  return decodeEntities(output).replace(/\n\s*\n\s*\n/g, '\n\n').trim();
}
