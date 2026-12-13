import { Fragment, useLayoutEffect, useRef, useState } from 'react';

// Measure real browser line breaks so each visible line moves as one unit.
export default function ScrollLines({ text }) {
  const measure = useRef(null);
  const [lines, setLines] = useState([]);

  useLayoutEffect(() => {
    const element = measure.current;
    let frame = 0;
    let disposed = false;
    const readLines = () => {
      frame = 0;
      const grouped = [];
      let previousTop = -Infinity;
      for (const word of element.children) {
        const top = word.offsetTop;
        if (Math.abs(top - previousTop) > 2) grouped.push([]);
        grouped[grouped.length - 1].push(word.textContent);
        previousTop = top;
      }
      const next = grouped.map((words) => words.join(' '));
      setLines((current) => current.join('\n') === next.join('\n') ? current : next);
    };
    const schedule = () => { if (!disposed && !frame) frame = requestAnimationFrame(readLines); };
    readLines();
    const resize = new ResizeObserver(schedule);
    resize.observe(element);
    document.fonts.ready.then(schedule);
    return () => { disposed = true; cancelAnimationFrame(frame); resize.disconnect(); };
  }, [text]);

  return (
    <span className="scroll-lines">
      <span className="visually-hidden">{text}</span>
      <span className="scroll-lines__measure" ref={measure} aria-hidden="true">
        {text.split(' ').map((word, index) => (
          <Fragment key={index}>{index > 0 && ' '}<span>{word}</span></Fragment>
        ))}
      </span>
      <span className="scroll-lines__visual" aria-hidden="true">
        {(lines.length ? lines : [text]).map((line, index) => (
          <span className="scroll-lines__mask" key={`${index}-${line}`}>
            <span className="scroll-lines__line" style={{ '--line-start': lines.length > 1 ? index / (lines.length - 1) * 0.65 : 0 }}>{line}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
