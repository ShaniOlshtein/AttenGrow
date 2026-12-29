import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Plant, { FULL_BLOOM, Mood, Species, stageLabel } from "../bloom/Plant";
import SeedPicker from "../bloom/SeedPicker";
import { useTween } from "../bloom/useTween";
import { Logo } from "../components/common";
import Scenery from "../components/Scenery";

const STEPS = [
  { level: 0, mood: "still" as const, title: "מוסיפים תוכן", text: "סרטון YouTube, טקסט או דף אינטרנט — לפי נושאים (ערוגות)." },
  { level: 6, mood: "grow" as const, title: "לומדים מול המצלמה", text: "המודל רץ בדפדפן בלבד. הצמח גדל רק כשאתם מרוכזים." },
  { level: FULL_BLOOM, mood: "grow" as const, title: "הגינה צומחת", text: "כל סשן נשתל בגינה. כל פריחה מזכה בהפסקה אמיתית." },
];
const MOODS: { mood: Mood; title: string; text: string }[] = [
  { mood: "grow", title: "מרוכזים", text: "הצמח זקוף, מתנדנד בעדינות וממשיך לגדול." },
  { mood: "droop", title: "הריכוז ירד", text: "הוא מתכופף קצת ומזכיר בנעימות לחזור." },
  { mood: "sleep", title: "קמתם מהמצלמה", text: "הוא נרדם ומחכה לכם. הצמח אף פעם לא מת." },
];
const GROW_MS = 7000;

const stageAt = (level: number) =>
  stageLabel(level >= FULL_BLOOM ? "flower" : level >= 7 ? "bud" : level >= 3 ? "leaves" : level >= 1 ? "sprout" : "seed", level);

/** Try the plant: pick a seed and drag it from seed to bloom. */
function PlantDemo() {
  const [species, setSpecies] = useState<Species>("sunflower");
  const [target, setTarget] = useState(FULL_BLOOM);
  const [playing, setPlaying] = useState(false);
  const level = useTween(target, playing && target > 0 ? GROW_MS : 400);
  useEffect(() => {
    // rewound to the seed: now let it grow
    if (playing && target === 0 && level === 0) setTarget(FULL_BLOOM);
    if (playing && target === FULL_BLOOM && level === FULL_BLOOM) setPlaying(false);
  }, [playing, target, level]);
  const pct = Math.round((level / FULL_BLOOM) * 100);
  return (
    <>
      <div className="hero-card">
        <SeedPicker value={species} onChange={setSpecies} legend="איזה זרע הייתם שותלים?" />
        <label className="grow-label">
          <span className="row between">
            גררו מזרע לפריחה <span className="pill">{stageAt(level)}</span>
          </span>
          <input type="range" min={0} max={FULL_BLOOM} step={0.05} value={playing ? level : target} aria-valuetext={`${stageAt(level)}, ${pct}%`}
            onChange={(e) => {
              setPlaying(false);
              setTarget(Number(e.target.value));
            }} />
        </label>
        <button type="button" className="btn ghost" disabled={playing}
          onClick={() => {
            setPlaying(true);
            setTarget(level === 0 ? FULL_BLOOM : 0);
          }}>
          ▶ לראות אותו צומח
        </button>
      </div>
      <div className="hero-plant">
        <Plant level={level} species={species} mood="grow" size={360} label="צמח לדוגמה" />
      </div>
    </>
  );
}

export default function Landing() {
  return (
    <main className="landing-page">
      <section className="hero">
        <Scenery />
        <header className="landing-top"><Logo /></header>
        <div className="hero-grid">
          <div className="hero-text">
            <p className="tagline">תתרכזו — ותראו מה צומח</p>
            <h1>הריכוז שלכם הוא מה שגורם לו לפרוח</h1>
            <p>
              ללמוד לבד בבית זה קשה — אף אחד לא שם לב כשהמחשבות נודדות. ב-AttenGrow כל סשן לימוד שותל זרע, והוא גדל רק בזמן
              שאתם באמת מרוכזים.
            </p>
            <div className="row">
              <Link className="btn big" to="/register">הרשמה</Link>
              <Link className="btn big ghost" to="/login">התחברות</Link>
            </div>
          </div>
          <PlantDemo />
        </div>
      </section>
      <section className="band">
        <h2>איך זה עובד</h2>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="card step">
              <span className="step-num">{i + 1}</span>
              <Plant level={s.level} mood={s.mood} size={120} label={s.title} />
              <h3>{s.title}</h3>
              <p className="muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="band sun-band">
        <h2>הצמח מגיב אליכם</h2>
        <div className="steps">
          {MOODS.map((m) => (
            <div key={m.mood} className="card mood-card">
              <Plant level={FULL_BLOOM} mood={m.mood} size={150} label={m.title} />
              <h3>{m.title}</h3>
              <p className="muted">{m.text}</p>
            </div>
          ))}
        </div>
      </section>
      <p className="muted privacy-note">🔒 הווידאו ונקודות הפנים לא יוצאים מהדפדפן — לשרת נשלח רק ציון ריכוז.</p>
    </main>
  );
}
