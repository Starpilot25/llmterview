"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/components/ui";
import { TextField } from "@/components/TextField";
import { LANGUAGES, languageName, MAX_EXTRA_LANGUAGES } from "@/lib/languages";

/**
 * The languages for this interview: what the user added, plus suggestions for the role.
 * A removed suggestion stays away until the role changes. What's on screen is exactly what's used.
 */
export function useLanguages(role: string) {
  const [added, setAdded] = useState<string[]>([]);
  const [suggested, setSuggested] = useState<string[]>([]);
  useEffect(() => {
    const r = role.trim();
    let stale = false;
    const t = window.setTimeout(
      async () => {
        const res = r.length >= 3 ? await api<{ languages: string[] }>("/api/languages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: r }) }) : null;
        if (!stale) setSuggested(res?.ok ? res.data.languages : []);
      },
      r.length >= 3 ? 700 : 0,
    );
    return () => {
      stale = true;
      window.clearTimeout(t);
    };
  }, [role]);
  const languages = [...new Set([...added, ...suggested])].slice(0, MAX_EXTRA_LANGUAGES);
  return {
    languages,
    isSuggested: (c: string) => suggested.includes(c) && !added.includes(c),
    // Keep the ones showing, so adding one never pushes a suggestion out
    add: (c: string) => setAdded((a) => (languages.length >= MAX_EXTRA_LANGUAGES ? a : [...new Set([...a, c])])),
    remove: (c: string) => {
      setAdded((a) => a.filter((x) => x !== c));
      setSuggested((s) => s.filter((x) => x !== c));
    },
  };
}

export function LanguagePicker({ languages, isSuggested, add, remove }: ReturnType<typeof useLanguages>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const addBtn = useRef<HTMLButtonElement>(null);
  const full = languages.length >= MAX_EXTRA_LANGUAGES;
  const anySuggested = languages.some(isSuggested);
  const found = LANGUAGES.filter((l) => !languages.includes(l.code) && l.name.toLowerCase().includes(query.trim().toLowerCase()));
  const close = () => {
    setOpen(false);
    setQuery("");
    addBtn.current?.focus();
  };

  return (
    <div className="field" role="group" aria-labelledby="lang-label">
      <span id="lang-label" className="lang-label">Languages you may use in your answers</span>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <span className="chip">English</span>
        {languages.map((c) => (
          <span key={c} className="chip info">
            {languageName(c)}
            {isSuggested(c) ? <span className="sr-only"> (suggested)</span> : null}
            <button type="button" className="chip-x" aria-label={`Remove ${languageName(c)}`} onClick={() => remove(c)}>
              ×
            </button>
          </span>
        ))}
        {!full ? (
          <button ref={addBtn} type="button" className="btn btn-text btn-sm" aria-expanded={open} aria-controls="lang-panel" onClick={() => (open ? close() : setOpen(true))}>
            {open ? "Close" : "+ Add language"}
          </button>
        ) : null}
      </div>
      {open && !full ? (
        <div id="lang-panel" className="stack-sm" onKeyDown={(e) => e.key === "Escape" && close()}>
          <TextField id="lang-search" label="Search languages" value={query} onChange={setQuery} autoComplete="off" />
          <div className="lang-list" role="group" aria-label="Languages">
            {found.map((l) => (
              <button
                key={l.code}
                type="button"
                className="btn btn-text btn-sm"
                onClick={() => {
                  add(l.code);
                  close();
                }}
              >
                {l.name}
                {l.tested ? null : <span className="muted small">beta</span>}
              </button>
            ))}
            {!found.length ? <span className="muted small">We can&apos;t transcribe that language yet.</span> : null}
          </div>
          <span className="help">&ldquo;Beta&rdquo; means we haven&apos;t tested how well it&apos;s transcribed.</span>
        </div>
      ) : null}
      <span className="help" role="status">
        {anySuggested ? "Suggested for this role. Remove it if you'll only speak English. " : ""}
        {full ? `You can use up to ${MAX_EXTRA_LANGUAGES} besides English. ` : ""}The interviewer always speaks English.
      </span>
    </div>
  );
}
