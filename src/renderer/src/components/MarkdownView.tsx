import React, { useMemo } from 'react';
import { marked } from 'marked';

interface MarkdownViewProps {
  content: string;
  className?: string;
}

const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
  'em', 'strong', 'del', 's', 'a', 'img',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
]);

function isSafeUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val) return false;
  if (val.startsWith('#') || val.startsWith('/')) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function sanitizeHtml(dirty: string): string {
  const doc = new DOMParser().parseFromString(dirty, 'text/html');
  const walk = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as Element;
      const tag = el.tagName.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        el.remove();
        continue;
      }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const allowed =
          (tag === 'a' && (name === 'href' || name === 'title')) ||
          (tag === 'img' && (name === 'src' || name === 'alt' || name === 'title')) ||
          ((tag === 'code' || tag === 'pre') && name === 'class');
        if (!allowed) {
          el.removeAttribute(attr.name);
        }
      }
      if (tag === 'a') {
        const href = el.getAttribute('href') || '';
        if (!isSafeUrl(href)) {
          el.removeAttribute('href');
        } else if (href.startsWith('http://') || href.startsWith('https://')) {
          el.setAttribute('rel', 'noopener noreferrer');
          el.setAttribute('target', '_blank');
        }
      }
      if (tag === 'img') {
        const src = el.getAttribute('src') || '';
        if (!isSafeUrl(src)) {
          el.remove();
          continue;
        }
      }
      walk(el);
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

const MarkdownView: React.FC<MarkdownViewProps> = ({ content, className = '' }) => {
  const html = useMemo(() => {
    const raw = marked(content || '', {
      breaks: true,
      gfm: true,
    }) as string;
    return sanitizeHtml(raw);
  }, [content]);

  return (
    <div
      className={`markdown ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

export default MarkdownView;