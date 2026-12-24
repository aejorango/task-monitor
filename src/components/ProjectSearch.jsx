// src/components/ProjectSearch.jsx — find a project by typing part of its
// name, then pick it. Opened by the goal editor's "+ Add existing project"
// (on request: it was a plain list, with nothing to search it by).
//
// It opens in the page, not as a floating menu: the goal editor scrolls, and a
// menu inside a scrolling box is cut off at its edge. Closing it, Escape
// included, belongs to the editor that opened it.

import { useEffect, useId, useRef, useState } from 'react';
import { searchProjects } from '../services/projectPicker';

/**
 * @param {Array}    groups  [[workspaceName, projects], …]
 * @param {string[]} linked  ids already added: listed, marked, not pickable
 * @param {Function} onPick  called with the chosen project's id
 */
export default function ProjectSearch({ id, groups, linked = [], onPick }) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);           // index among the pickable ones
  const box = useRef(null);
  const input = useRef(null);
  const uid = useId();

  const found = searchProjects(groups, text);
  const pickable = found.flatMap(([, list]) => list).filter((p) => !linked.includes(p.id));
  const current = pickable[Math.min(active, pickable.length - 1)] || null;
  const optionId = (p) => `${uid}-${p.id}`;

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  const move = (step) => {
    if (!pickable.length) return;
    const next = (pickable.indexOf(current) + step + pickable.length) % pickable.length;
    setActive(next);
    document.getElementById(optionId(pickable[next]))?.scrollIntoView?.({ block: 'nearest' });
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    if (e.key === 'Enter') { e.preventDefault(); if (current) onPick(current.id); }
  };

  return (
    <div className="psearch" id={id} ref={box}>
      <input
        ref={input}
        type="search"
        className="input input-sm"
        role="combobox"
        aria-expanded="true"
        aria-autocomplete="list"
        aria-controls={`${uid}-list`}
        aria-activedescendant={current ? optionId(current) : undefined}
        aria-label="Search projects"
        placeholder="Search projects"
        autoComplete="off"
        value={text}
        onChange={(e) => { setText(e.target.value); setActive(0); }}
        onKeyDown={onKeyDown}
      />
      <div className="psearch-list" id={`${uid}-list`} role="listbox" aria-label="Projects">
        {found.map(([ws, list]) => (
          <div key={ws} role="group" aria-label={ws}>
            <div className="psearch-ws" aria-hidden="true">{ws}</div>
            {list.map((p) => {
              const added = linked.includes(p.id);
              return (
                <button
                  key={p.id}
                  id={optionId(p)}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={p === current}
                  disabled={added}
                  className={`psearch-item${p === current ? ' is-active' : ''}`}
                  onClick={() => onPick(p.id)}
                >
                  <span className="goal-proj-chip-dot" style={{ background: p.color || 'var(--c-text-3)' }} />
                  <span className="psearch-name">{p.name}</span>
                  {added && <span className="psearch-added">Added</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {!found.length && (
        <p className="psearch-none" role="status">
          {text.trim() ? `No project matches “${text.trim()}”.` : 'There are no projects yet.'}
        </p>
      )}
    </div>
  );
}
