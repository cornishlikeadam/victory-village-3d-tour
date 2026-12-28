import { Fragment } from 'react';

/** Words that rise into focus one after another whenever the text changes. */
export function Swap({ text, from = 0 }: { text: string; from?: number }) {
  return (
    <span key={text} className="swap">
      {text.split(' ').map((word, i) => (
        // The space sits outside the word, so a line never starts with one.
        <Fragment key={i}>{i ? ' ' : ''}<span style={{ '--i': i + from } as React.CSSProperties}>{word}</span></Fragment>
      ))}
    </span>
  );
}
