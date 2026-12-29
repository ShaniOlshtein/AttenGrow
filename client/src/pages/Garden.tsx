import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Plant, { FULL_BLOOM, SPECIES, SPECIES_NAME, stageLabel, toSpecies } from "../bloom/Plant";
import { Loading } from "../components/common";
import HistoryList from "../components/HistoryList";
import { flushPendingEnds } from "../focus/pendingEnds";
import { useApi } from "../hooks/useApi";
import { flowerColor } from "../lib/score";
import { fmtDate } from "../lib/text";
import type { Season } from "../types";

export type GardenPlant = {
  session_id: string;
  title: string;
  species: string;
  bed: string;
  started_at: string;
  average_score: number | null;
  focused_minutes: number;
  level: number;
  level_exact: number;
  stage: string;
  blooms: number;
};
type Bed = { name: string; plants: GardenPlant[]; focused_minutes: number; average_score: number | null };
type SharedPlant = { room_code: string; names: string[]; created_at: string };
type GardenData = { beds: Bed[]; total_plants: number; flowers: number; shared_plants: SharedPlant[]; season: Season };

const collected = (beds: Bed[]) => new Set(beds.flatMap((b) => b.plants.map((p) => toSpecies(p.species)))).size;

export default function Garden() {
  // plants still waiting to be saved (ended without a network) are planted first, so they show up right away
  const [flushed, setFlushed] = useState(false);
  useEffect(() => {
    flushPendingEnds().finally(() => setFlushed(true));
  }, []);
  const { data, error } = useApi<GardenData>(flushed ? `/api/garden?tz_offset=${new Date().getTimezoneOffset()}` : null);
  const season = data?.season;

  return (
    <div className="stack">
      <section className={`card garden season-${season?.key ?? "none"}`}>
        <div className="garden-intro row between">
          <div>
            <p className="garden-kicker">הפינה הירוקה שלכם</p>
            <h1>הגינה שלי</h1>
            <p className="muted">כל סשן שהסתיים נשתל כאן. הגובה לפי דקות הריכוז, וגוון הפרח מתעשר ככל שהממוצע גבוה יותר.</p>
          </div>
          {season && (
            <span className="season-chip">
              {season.emoji} עונת {season.name}
            </span>
          )}
        </div>
        {error && <p className="alert error">{error}</p>}
        {data === null ? (
          !error && <Loading />
        ) : data.total_plants === 0 ? (
          <p className="empty">הגינה עוד ריקה. פתחו תוכן מהספרייה, לחצו "התחל סשן" — והצמח הראשון יישתל כאן 🌱</p>
        ) : (
          <>
            <ul className="garden-stats" aria-label="סיכום הגינה">
              <li className="pill">🌱 צמחים שנשתלו: {data.total_plants}</li>
              <li className="pill">✨ בפריחה מלאה: {data.flowers}</li>
              <li className="pill">🏆 מינים שנאספו: {collected(data.beds)}/{SPECIES.length}</li>
            </ul>
            {data.shared_plants.length > 0 && <SharedBed plants={data.shared_plants} />}
            {data.beds.map((b) => (
              <GardenBed key={b.name} bed={b} />
            ))}
          </>
        )}
      </section>
      {flushed && <HistoryList />}
    </div>
  );
}

function SharedBed({ plants }: { plants: SharedPlant[] }) {
  return (
    <div className="bed" aria-label="ערוגה משותפת">
      <div className="bed-head">
        <h2>🤝 פרחנו ביחד</h2>
      </div>
      <div className="bed-soil">
        {plants.map((p) => (
          <div key={p.room_code} className="garden-plant" title={p.names.join(" + ")}>
            <Plant level={FULL_BLOOM} species="lotus" color="gold" mood="grow" size={120} pot={false}
              label={`צמח משותף: ${p.names.join(" ו-")}`} />
            <span className="gp-title" dir="auto">{p.names.join(" + ")}</span>
            <span className="gp-meta">{fmtDate(p.created_at)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function GardenBed({ bed }: { bed: Bed }) {
  return (
    <div className="bed" aria-label={`ערוגה ${bed.name}`}>
      <div className="bed-head">
        <h2>
          <span aria-hidden="true">🌱</span> <bdi>{bed.name}</bdi>
        </h2>
        <span className="muted small">
          {bed.focused_minutes} דק׳ מרוכזות · ממוצע {bed.average_score?.toFixed(2) ?? "—"}
        </span>
      </div>
      <div className="bed-soil">
        {bed.plants.map((p) => (
          <Link key={p.session_id} to={`/history/${p.session_id}`} className="garden-plant" title={`${p.title} · ${fmtDate(p.started_at)}`}>
            <Plant level={p.level_exact ?? p.level} species={toSpecies(p.species)} color={flowerColor(p.average_score)} mood="still" pot={false}
              size={100 + Math.min(30, p.focused_minutes)} label={`${SPECIES_NAME[toSpecies(p.species)]}: ${p.title}`} />
            <span className="gp-title" dir="auto">{p.title}</span>
            <span className="gp-meta">
              {stageLabel(p.stage, p.level_exact ?? p.level)} · {Math.round(p.focused_minutes)} דק׳{p.blooms > 1 ? ` · 🌼×${p.blooms}` : ""}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
