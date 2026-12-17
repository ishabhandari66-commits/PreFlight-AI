export function adfToText(node) {
  if (!node) return '';

  if (Array.isArray(node)) {
    return node.map(adfToText).join('');
  }

  if (node.type === 'text') {
    return node.text || '';
  }

  if (node.type === 'hardBreak') {
    return '\n';
  }

  if (node.type === 'orderedList') {
    return (node.content || [])
      .map((item, index) => `${index + 1}. ${adfToText(item).trim()}`)
      .join('\n') + '\n';
  }

  if (node.type === 'bulletList') {
    return (node.content || [])
      .map(item => `• ${adfToText(item).trim()}`)
      .join('\n') + '\n';
  }

  const content = (node.content || []).map(adfToText).join('');

  switch (node.type) {
    case 'paragraph':
    case 'heading':
    case 'codeBlock':
      return content + '\n';

    case 'blockquote':
      return content
        .trim()
        .split('\n')
        .map(line => `> ${line}`)
        .join('\n') + '\n';

    default:
      return content;
  }
}