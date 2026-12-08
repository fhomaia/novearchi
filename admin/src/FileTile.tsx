import type { ReactNode } from 'react';
import { Icon } from './icons';
import { sizeLabel } from './projects';
import type { FileRef } from '../../src/projects/stages';

/** "PDF", "DOCX"… from a file name; "ARQ" without one */
const extensionOf = (name: string) => {
  const ext = name.includes('.') ? name.split('.').pop()!.toUpperCase() : '';
  return ext && ext.length <= 4 ? ext : 'ARQ';
};

/** "8 dez 2026" */
const dateShort = (iso: string) =>
  new Date(iso)
    .toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Sao_Paulo' })
    .replace(/\./g, '')
    .replace(/ de /g, ' ');

/**
 * A file shown like a desktop icon: the document with its type, the name below, then size and day
 * (or `meta`). Opens the file; `menu` (a ⋮ button) goes beside it.
 */
export function FileTile({ file, href, meta, menu }: { file: FileRef; href: string; meta?: string; menu?: ReactNode }) {
  return (
    <div className="file-tile-row">
      <a href={href} target="_blank" rel="noopener noreferrer" className="file-tile" title={file.name}>
        <span className="file-tile-icon">
          <Icon name="file" size={52} stroke={0.9} />
          <span className="file-tile-ext">{extensionOf(file.name)}</span>
        </span>
        <span className="file-tile-name">{file.name}</span>
        <span className="file-tile-meta">{meta ?? `${sizeLabel(file.size)} · ${dateShort(file.at)}`}</span>
      </a>
      {menu}
    </div>
  );
}
