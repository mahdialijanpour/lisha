// Only site-relative editorial links. All other input is displayed as plain text.
const link = /\[([^\[\]\n]{1,180})\]\((\/(?:[a-z0-9-]+\/){0,2})\)/g;

export function articleLinks(text) {
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(link)) {
    parts.push(text.slice(start, match.index), { label: match[1], href: match[2] });
    start = match.index + match[0].length;
  }
  parts.push(text.slice(start));
  return parts;
}

export function articleBlocks(text) {
  const blocks = [];
  let current;
  for (const line of text.split(/\r?\n/).map((s) => s.trim())) {
    if (!line) current = null;
    else if (line.startsWith('## ')) {
      blocks.push({ type: 'heading', text: line.slice(3).trim(), id: 'section-' + blocks.length });
      current = null;
    } else if (line.startsWith('- ')) {
      if (current?.type !== 'list') {
        current = { type: 'list', items: [] };
        blocks.push(current);
      }
      current.items.push(line.slice(2));
    } else if (current?.type === 'paragraph') current.text += '\n' + line;
    else {
      current = { type: 'paragraph', text: line };
      blocks.push(current);
    }
  }
  return blocks;
}

export function articleLead(text) {
  const lines = text.trim().split(/\r?\n/);
  const intro = lines.find((line) => line.trim() && !/^(?:##|-) /.test(line.trim())) || lines[0];
  return intro.replace(link, '$1').replace(/^(?:##|-) /, '');
}
