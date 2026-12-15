"use client";
import type { ReactNode } from "react";

// Material Design 3 outlined text field with a floating label. The outline is a <fieldset>/<legend>,
// so the gap in the border where the label sits is real (no painted background), and works on glass.
type Common = { id: string; label: string; help?: ReactNode; className?: string };

type InputProps = Common & {
  kind?: "input";
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  autoComplete?: string;
};
type AreaProps = Common & { kind: "textarea"; value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number; rows?: number };
type SelectProps = Common & { kind: "select"; value: string; onChange: (v: string) => void; children: ReactNode };

export function TextField(props: InputProps | AreaProps | SelectProps) {
  const helpId = props.help ? `${props.id}-help` : undefined;
  const isSelect = props.kind === "select";
  return (
    <div className={`tf ${isSelect ? "tf-select tf-floated" : ""} ${props.className ?? ""}`}>
      <div className="tf-box">
        {props.kind === "select" ? (
          <select id={props.id} className="tf-control" value={props.value} onChange={(e) => props.onChange(e.target.value)} aria-describedby={helpId}>
            {props.children}
          </select>
        ) : props.kind === "textarea" ? (
          <textarea
            id={props.id}
            className="tf-control"
            value={props.value}
            onChange={(e) => props.onChange(e.target.value)}
            placeholder={props.placeholder ?? " "}
            maxLength={props.maxLength}
            rows={props.rows ?? 3}
            aria-describedby={helpId}
          />
        ) : (
          <input
            id={props.id}
            className="tf-control"
            value={props.value}
            onChange={(e) => props.onChange(e.target.value)}
            placeholder={props.placeholder ?? " "}
            maxLength={props.maxLength}
            autoComplete={props.autoComplete}
            aria-describedby={helpId}
          />
        )}
        <label htmlFor={props.id} className="tf-label">
          {props.label}
        </label>
        <fieldset className="tf-outline" aria-hidden="true">
          <legend>
            <span>{props.label}</span>
          </legend>
        </fieldset>
      </div>
      {props.help ? (
        <div id={helpId} className="tf-help">
          {props.help}
        </div>
      ) : null}
    </div>
  );
}
