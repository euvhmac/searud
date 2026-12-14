import type { ReactNode } from 'react';
import wordmarkUrl from '../assets/brand/wordmark.webp';
import { Frame } from './ui/Frame';
import './PageShell.css';

export interface PageShellProps {
  /** The title on the iron band of the frame; also what names the page. Absent: a plain frame. */
  title?: string;
  /** A page of running text (the privacy policy) is wider, so the lines stay readable. */
  wide?: boolean;
  children: ReactNode;
}

/**
 * The frame of the pages that are not the title screen (I2 spec, 7.4): the privacy policy and the
 * router's own screens (error, not found, loading). The `h1` is always "Searud", with the wordmark
 * as decoration beside it, so every one of those pages keeps a single `h1` that names the app.
 */
export function PageShell({ title, wide = false, children }: PageShellProps) {
  return (
    <main className="page-shell" data-wide={wide ? '' : undefined}>
      <h1 className="page-shell__title">
        <span className="visually-hidden">Searud</span>
        <img
          className="page-shell__wordmark"
          src={wordmarkUrl}
          alt=""
          width={1000}
          height={246}
          draggable={false}
        />
      </h1>
      <Frame title={title} className="page-shell__frame">
        {children}
      </Frame>
    </main>
  );
}
