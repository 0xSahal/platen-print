import { useId, type ReactNode } from "react";
import { STAGE_INFO, type Stage } from "@/engine/pipeline";

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (p: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId(), note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? "font-bold text-bad" : "text-soft"}`}>{note}</p>}
    </div>
  );
}

const TONES = { neutral: "bg-well text-ink", ok: "bg-ok-wash text-ok", warn: "bg-warn-wash text-warn", bad: "bg-bad-wash text-bad", accent: "bg-accent-wash text-accent-deep" };
export type Tone = keyof typeof TONES;
export const Tag = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm px-2 py-0.5 text-sm font-bold ${TONES[tone]}`}>{children}</span>;

const STAGE_TONE: Record<Stage, Tone> = { quote: "neutral", order: "warn", artwork: "warn", proof: "accent", production: "ok", completed: "neutral" };
export const StageTag = ({ stage }: { stage: Stage }) => <Tag tone={STAGE_TONE[stage]}>{STAGE_INFO[stage].label}</Tag>;

export const Notice = ({ tone = "neutral", children, role }: { tone?: Tone; children: ReactNode; role?: string }) => <div role={role} className={`rounded-md px-4 py-3 text-[0.95rem] ${TONES[tone]}`}>{children}</div>;

export const Empty = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="rounded-lg border border-dashed border-edge px-6 py-12 text-center"><h2 className="text-2xl">{title}</h2><div className="mx-auto mt-2 max-w-md text-soft">{children}</div></div>
);

/** Registration marks for the four corners of a positioned box. */
export const RegMarks = () => <>{["-left-[9px] -top-[9px]", "-right-[9px] -top-[9px]", "-left-[9px] -bottom-[9px]", "-right-[9px] -bottom-[9px]"].map((c) => <i key={c} aria-hidden className={`reg ${c}`} />)}</>;

export const dateFmt = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
export const timeFmt = (d: Date | string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
