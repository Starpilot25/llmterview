"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { measureRows } from "@/lib/measures";
import type { TurnMeasures } from "@/lib/types";

/** The spec's four measures (F3) as values, one click away so the page stays clean (DECISIONS.md #91). */
export function MeasuresPopover({ measures, hasMin, typed, label }: { measures: TurnMeasures; hasMin: boolean; typed: boolean; label: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  return (
    <>
      <button ref={button} type="button" className="btn btn-text btn-sm" aria-label={`Measures for ${label}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="chart" size={18} />
        Measures
      </button>
      {open ? (
        <>
          <div className="ms-away" onClick={() => setOpen(false)} />
          <div className="glass popover ms" role="group" aria-label={`Measures for ${label}`}>
            <dl>
              {measureRows(measures, hasMin).map((r) => (
                <div key={r.name}>
                  <dt>{r.name}</dt>
                  <dd>
                    <strong>{r.value}</strong>
                    {r.flagged ? <span className="chip flag">Flagged</span> : null}
                  </dd>
                  <dd className="ms-more">Goal: {r.goal}{r.detail ? <><br />Counted: {r.detail}</> : null}</dd>
                </div>
              ))}
            </dl>
            {typed ? <p className="ms-more">This answer was typed, so its times are estimates.</p> : null}
          </div>
        </>
      ) : null}
    </>
  );
}
