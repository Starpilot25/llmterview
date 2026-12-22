import { Icon, type IconName } from "@/components/Icon";
import { MARK_NAMES, NOT_GRADED_TEXT, STRUCTURES, type Mark, type Recommendation, type StructureGrade } from "@/lib/structure";

const ICONS: Record<Mark, IconName> = { clear: "check", partial: "warning", missing: "error" };

/** The recommended structure for a question. With a grade, how each part was marked; without one, only how to use it. */
export function StructureBox({ recommended, grade, skipped }: { recommended: Recommendation; grade: StructureGrade | null; skipped: boolean }) {
  const s = STRUCTURES[recommended.id];
  const why = skipped ? "skipped" : grade?.notGraded;
  const graded = grade && !grade.notGraded ? grade : null;
  return (
    <section className="st" aria-label={`${graded ? "Structure grade" : "Recommended structure"}: ${s.name}`}>
      <div className="st-head">
        <strong>{graded ? "Structure" : "Recommended structure"}: {s.name}</strong>
        {graded ? <span className="st-score">{graded.score}%</span> : null}
      </div>
      <p className="muted small">{recommended.why}</p>
      {why ? <p className="small"><strong>Not graded:</strong> {NOT_GRADED_TEXT[why]}. It doesn&apos;t affect your average.</p> : null}
      <dl className="st-parts">
        {s.parts.map((p) => {
          const g = graded?.parts.find((x) => x.key === p.key);
          return (
            <div key={p.key}>
              <dt>{p.name}</dt>
              <dd>
                {g ? <span className="st-mark"><Icon name={ICONS[g.mark]} size={16} />{MARK_NAMES[g.mark]}</span> : p.what}
                {g && g.mark !== "clear" ? <p className="muted small">{g.note ?? p.what}</p> : null}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
