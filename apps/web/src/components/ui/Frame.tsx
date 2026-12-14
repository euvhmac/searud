import { type ComponentPropsWithRef, type ReactNode, useId } from 'react';
import { cx } from './cx';
import './nine-slice.css';
import './Frame.css';

export type FrameHeadingLevel = 2 | 3 | 4 | 5 | 6;

export interface FrameProps extends Omit<ComponentPropsWithRef<'section'>, 'title'> {
  /** The title sits on the iron band of the top border. Without it the frame has no heading. */
  title?: ReactNode;
  /** Level of the title's heading (default 2): the page decides where the frame sits. */
  headingLevel?: FrameHeadingLevel;
}

/**
 * The window frame (I2 spec, 5.2): iron and wood, nine-slice. With a `title`, the frame is a
 * region named by its heading; without one it is a plain box with no heading.
 */
export function Frame({ title, headingLevel = 2, className, children, ...rest }: FrameProps) {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;
  const hasTitle = title !== undefined && title !== null && title !== false;

  return (
    <section
      {...rest}
      className={cx('ui-frame', 'ui-nine-slice', className)}
      aria-labelledby={hasTitle ? titleId : rest['aria-labelledby']}
    >
      {hasTitle ? (
        <Heading id={titleId} className="ui-frame__title">
          {title}
        </Heading>
      ) : null}
      {children}
    </section>
  );
}
