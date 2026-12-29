/* Presentational parts of the watch-screen session panel (no state of their own). */
import { Link } from "react-router-dom";
import Plant, { Mood, Species, SPECIES_NAME, stageLabel } from "../bloom/Plant";
import SeedPicker from "../bloom/SeedPicker";
import { fmtClock } from "../lib/text";
import type { Growth } from "../types";
import { focusedText, SessionPhase } from "./focusLogic";

export type EndSummary = Growth & { reading_count: number; average_score: number | null };

export function PlantStage(p: {
  level: number;
  species: Species;
  mood: Mood;
  reviving: boolean;
  growth: Growth;
  showProgress: boolean;
  grew: boolean;
  /** seconds of focus without a drop, right now */
  streak?: number;
}) {
  const pct = Math.round(Math.min(1, p.growth.progress) * 100);
  const stage = stageLabel(p.growth.stage, p.growth.level_exact);
  return (
    <div className="plant-stage">
      <div className="plant-top">
        {p.showProgress && <span className="pill">🔥 {focusedText(p.streak ?? 0)} רצף</span>}
        <span className="plant-species">{SPECIES_NAME[p.species]}</span>
      </div>
      <Plant level={p.level} species={p.species} mood={p.mood} reviving={p.reviving} size={p.showProgress ? 185 : p.level > 0 ? 150 : 100} label={`הצמח שלך: ${stage}`} />
      {p.showProgress && (
        <>
          <p className="plant-caption" data-testid="plant-stage">
            {stage} · {focusedText(p.growth.focused_seconds)} מרוכזות
          </p>
          <div className="bloom-progress" aria-label={`התקדמות לפריחה: ${pct}%`} data-testid="bloom-progress">
            <div className="bar small-bar">
              <div className="bar-fill" style={{ width: `${pct}%`, background: "linear-gradient(90deg, var(--leaf-2), var(--sun))" }} />
            </div>
            <span className="muted small">
              לפריחה: {pct}%{p.grew ? " 🌱+" : ""}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

/** Before a session / after declining consent / after the session ended. */
export function SessionIntro({ phase, summary, savedForLater = false, error = "", onStart, seed }: {
  phase: SessionPhase;
  summary: EndSummary | null;
  savedForLater?: boolean;
  error?: string;
  onStart: () => void;
  seed?: { value: Species; recommended: Species; onChange: (s: Species) => void };
}) {
  return (
    <div className="stack">
      {phase === "idle" && <p className="muted small center-text">כל סשן שותל זרע — והוא גדל רק כשאת/ה מרוכז/ת.</p>}
      {phase === "declined" && (
        <p className="alert warn" role="status">
          בחרת לצפות בלי מדידה — זה בסדר גמור. בלי מצלמה לא נוכל למדוד ריכוז או לגדל צמח. אפשר להתחיל מדידה בכל רגע.
        </p>
      )}
      {phase === "ended" && summary && (
        <div className="alert ok" role="status">
          <strong>הסשן הסתיים ונשמר בהיסטוריה.</strong>{" "}
          {summary.reading_count > 0
            ? `${summary.reading_count} מדידות · ממוצע ${summary.average_score?.toFixed(2)}`
            : "לא נאספו מדידות בסשן הזה."}{" "}
          הצמח נשתל בגינה 🌱 <Link to="/history">לגינה שלי</Link>
        </div>
      )}
      {phase === "ended" && savedForLater && (
        <p className="alert warn" role="status" data-testid="saved-for-later">
          אין כרגע חיבור לשרת, אבל הצמח לא אבד 🌱 הוא יישתל בגינה אוטומטית כשהחיבור יחזור.
        </p>
      )}
      {phase === "ended" && error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {seed && <SeedPicker {...seed} legend={phase === "ended" ? "איזה צמח לגדל בסשן הבא?" : undefined} />}
      <button className="btn big" onClick={onStart}>
        {phase === "ended" ? "התחל סשן חדש" : "התחל סשן"}
      </button>
    </div>
  );
}

export function BreakBox({ secondsLeft, busy, onResume, onEnd }: { secondsLeft: number; busy: boolean; onResume: () => void; onEnd: () => void }) {
  return (
    <div className="break-box" role="status">
      <h3>☀️ הרווחת הפסקה!</h3>
      <p>הצמח פרח. המצלמה כבויה — קומו, תשתו מים, תזוזו קצת.</p>
      <div className="countdown" data-testid="break-countdown">
        {fmtClock(secondsLeft)}
      </div>
      <div className="row center">
        <button className="btn" onClick={onResume}>
          {secondsLeft > 0 ? "חזרה ללמידה עכשיו" : "חזרה ללמידה"}
        </button>
        <button className="btn danger" onClick={onEnd} disabled={busy}>
          סיים סשן
        </button>
      </div>
    </div>
  );
}

export function CameraControls(p: {
  cameras: MediaDeviceInfo[];
  cameraId: string;
  onCamera: (id: string) => void;
  autoPause: boolean | null; // null = the content can't be paused (text / web)
  onAutoPause: (on: boolean) => void;
}) {
  return (
    <div className="stack cam-select">
      <label>
        מצלמה
        <select value={p.cameraId} onChange={(e) => p.onCamera(e.target.value)}>
          {p.cameras.length === 0 && <option value="">מצלמת ברירת מחדל</option>}
          {p.cameras.map((c, i) => (
            <option key={c.deviceId || i} value={c.deviceId}>
              {c.label || `מצלמה ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
      {p.autoPause !== null && (
        <label className="check">
          <input type="checkbox" checked={p.autoPause} onChange={(e) => p.onAutoPause(e.target.checked)} />
          לעצור את הסרטון כשהריכוז נמוך
        </label>
      )}
    </div>
  );
}
