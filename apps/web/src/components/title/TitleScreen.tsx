import type { ReactNode } from 'react';
import wordmarkUrl from '../../assets/brand/wordmark.webp';
import { cx } from '../ui/cx';
import { TitleScene } from './TitleScene';
import './TitleScreen.css';

export interface TitleScreenProps {
  /** The menu: what the visitor can do now. Nothing while the screen is only waiting. */
  children?: ReactNode;
  /**
   * A contained copy for the design system page (I2 spec, 6): a `div` instead of the `main`, and
   * the wordmark is an image with no heading, so that page keeps its single `h1`.
   */
  preview?: boolean;
  className?: string;
}

/**
 * The title screen (I2 spec, 7.1): the scene fills the screen and, in the left third, a column
 * holds the wordmark and the menu. The `h1` still says "Searud": the text is for screen readers
 * and the wordmark image beside it is decoration.
 */
export function TitleScreen({ children, preview = false, className }: TitleScreenProps) {
  const Root = preview ? 'div' : 'main';
  const wordmark = (
    <img
      className="title-screen__wordmark-image"
      src={wordmarkUrl}
      alt=""
      width={1000}
      height={246}
      draggable={false}
    />
  );

  return (
    <Root className={cx('title-screen', className)} data-preview={preview ? '' : undefined}>
      <TitleScene />
      <div className="title-screen__column">
        {preview ? (
          <div className="title-screen__wordmark">{wordmark}</div>
        ) : (
          <h1 className="title-screen__wordmark">
            <span className="visually-hidden">Searud</span>
            {wordmark}
          </h1>
        )}
        <div className="title-menu">{children}</div>
      </div>
    </Root>
  );
}
