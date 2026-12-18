// src/components/InfoTip.jsx — an ⓘ that explains something, on request.
//
// /blueinnov-professional-design, rule 7: an explanation is not printed on the
// page; it waits behind an info icon beside the thing it explains. Hover or
// keyboard focus shows it, a click pins it open (that is how it works on a
// touch screen, which has no hover), and Escape or a click anywhere else
// closes it.
//
// The popover's content is ALWAYS rendered — `hidden` while closed, never
// unmounted. That matters twice: the page header portals its subtitle into a
// slot inside one of these, and a portal needs its target in the document;
// and text a test or a screen reader looks for is still there to be found.
//
// It is a real <button> with an accessible name and aria-expanded, and the
// popover is tied to it with aria-controls, so nothing here is mouse-only.

import { useEffect, useId, useRef, useState } from 'react';

export default function InfoTip({
  label = 'More information',
  children,
  className = '',
  align = 'start',
  popId: givenPopId,
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const rootRef = useRef(null);
  const autoId = useId();
  const popId = givenPopId || `info-${autoId.replace(/:/g, '')}`;
  const open = hover || focus || pinned;

  // Only while it is OPEN do we listen to the document, and only in the bubble
  // phase: a closed InfoTip must cost nothing, and it must never swallow an
  // Escape that a dialog or a menu is waiting for.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setPinned(false); setHover(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { setPinned(false); setHover(false); setFocus(false); }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span
      ref={rootRef}
      className={`infotip infotip-${align}${open ? ' is-open' : ''} ${className}`.trim()}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button
        type="button"
        className="infotip-btn"
        aria-label={label}
        aria-expanded={open}
        aria-controls={popId}
        onClick={(e) => {
          e.stopPropagation();
          // A click while it is only hovered/focused PINS it; a click on a
          // pinned one closes it.
          if (pinned) { setPinned(false); setHover(false); setFocus(false); } else setPinned(true);
        }}
        onFocus={() => setFocus(true)}
        onBlur={(e) => {
          if (!rootRef.current?.contains(e.relatedTarget)) setFocus(false);
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <path d="M8 7.2v3.9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="8" cy="5" r=".85" fill="currentColor" />
        </svg>
      </button>
      <span id={popId} className="infotip-pop" hidden={!open}>
        {children}
      </span>
    </span>
  );
}
