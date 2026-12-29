import { useEffect, useReducer, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import RoomPanel from "../bloom/RoomPanel";
import { toSpecies } from "../bloom/Plant";
import { nextGoal } from "../focus/focusLogic";
import type { Growth } from "../types";
import { EngineStatus } from "../focus/engine";
import { api, ApiError, Content, TYPE_LABEL } from "../api";
import { Loading, NotFound } from "../components/common";
import FocusPanel from "../focus/FocusPanel";
import { KEYS, storage } from "../lib/storage";
import YouTubePlayer, { PlayerHandle } from "../focus/YouTubePlayer";
import { INITIAL_PLAYBACK, reducePlayback } from "../focus/playback";

export default function ContentView() {
  const { id } = useParams();
  const [item, setItem] = useState<Content | null>(null);
  const [status, setStatus] = useState<"loading" | "ok" | "notfound" | "error">("loading");
  const [error, setError] = useState("");
  const player = useRef<PlayerHandle>(null);
  const reader = useRef<HTMLElement>(null);
  const openedAt = useRef(Date.now());
  const [params, setParams] = useSearchParams();
  const [room, setRoom] = useState<string | null>(() => params.get("room") ?? storage.get(KEYS.room, "session"));
  const [sessionId, setSessionId] = useState<string | null>(null);
  // single source of truth for the video's real state (measurement + growth depend on it)
  const [playback, dispatchPlayback] = useReducer(reducePlayback, INITIAL_PLAYBACK);
  const [manualPlayback, setManualPlayback] = useState(false);
  // "start" pressed in the library: ask for the camera at once - but not again after a refresh
  const loc = useLocation();
  const nav = useNavigate();
  const [autoStart] = useState(() => !!(loc.state as { start?: boolean } | null)?.start);
  useEffect(() => {
    if (autoStart) nav(loc.pathname + loc.search, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);
  const isVideo = item?.type === "youtube";
  useEffect(() => {
    if (!isVideo) return;
    const onVis = () => dispatchPlayback({ type: document.hidden ? "TAB_HIDDEN" : "TAB_VISIBLE" });
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [isVideo]);
  const [live, setLive] = useState<{ status: EngineStatus; onBreak: boolean; growth: Growth | null }>({ status: "loading", onBreak: false, growth: null });
  const enterRoom = (code: string) => {
    storage.set(KEYS.room, code, "session");
    setRoom(code);
    setParams({ room: code }, { replace: true });
  };
  const leaveRoom = () => {
    storage.remove(KEYS.room, "session");
    setRoom(null);
    setParams({}, { replace: true });
  };

  useEffect(() => {
    setStatus("loading");
    dispatchPlayback({ type: "SESSION_END" }); // another item: the old session's video state is gone
    setManualPlayback(false);
    api<Content>(`/api/content/${id}`)
      .then((c) => {
        setItem(c);
        setStatus("ok");
        openedAt.current = Date.now();
      })
      .catch((e: ApiError) => {
        if (e.status === 404) setStatus("notfound");
        else {
          setError(e.message);
          setStatus("error");
        }
      });
  }, [id]);

  if (status === "loading") return <Loading />;
  if (status === "notfound") return <NotFound />;
  if (status === "error" || !item) return <p className="alert error">{error}</p>;

  // position: YouTube = currentTime (s); text = character offset by scroll; web = elapsed seconds
  const getPosition = () => {
    if (item.type === "youtube") return player.current?.getTime() ?? 0;
    if (item.type === "text" && reader.current) {
      const el = reader.current;
      const max = el.scrollHeight - el.clientHeight;
      return max > 0 ? Math.round((el.scrollTop / max) * item.source.length) : 0;
    }
    return (Date.now() - openedAt.current) / 1000;
  };

  return (
    <div className="stack">
      <div className="row between">
        <div>
          <h1><bdi>{item.title}</bdi></h1>
          <p className="muted">{TYPE_LABEL[item.type]}{item.bed && <> · ערוגה: <bdi>{item.bed}</bdi></>}</p>
        </div>
        <Link to="/library" className="btn ghost">חזרה לספרייה</Link>
      </div>
      <div className="watch-grid">
        <section className="card viewer">
          {item.type === "youtube" && item.youtube_id && (
            <YouTubePlayer ref={player} videoId={item.youtube_id} title={item.title}
              onEvent={dispatchPlayback} onFallback={() => setManualPlayback(true)} />
          )}
          {item.type === "text" && (
            <article className="reading" ref={reader} dir="auto" tabIndex={0} aria-label="טקסט לקריאה">{item.source}</article>
          )}
          {item.type === "web" && (
            <>
              <p className="muted small">
                אתרים רבים חוסמים הצגה בתוך דף אחר. אם הדף לא מופיע — פתחו אותו בחלון חדש, והמדידה תמשיך לפי זמן.
              </p>
              <a className="btn" href={item.source} target="_blank" rel="noopener noreferrer">פתח בחלון חדש</a>
              <iframe className="web-frame" title={item.title} src={item.source}
                sandbox="allow-scripts allow-same-origin allow-popups" referrerPolicy="no-referrer" />
            </>
          )}
          {sessionId && live.growth && (
            <div className="next-goal" data-testid="next-goal">
              <span><strong>היעד הבא:</strong> {nextGoal(live.growth)}</span>
              <strong className="next-pct">{Math.round(Math.min(1, live.growth.progress) * 100)}%</strong>
            </div>
          )}
        </section>
        <div className="stack side">
          <FocusPanel contentId={item.id} species={toSpecies(item.species)} autoStart={autoStart} roomCode={room} onSession={setSessionId}
            playback={isVideo ? playback : null} onPlayback={dispatchPlayback} manualPlayback={manualPlayback}
            hooks={{
              getPosition,
              pause: item.type === "youtube" ? () => player.current?.pause() : undefined,
              isPlaying: item.type === "youtube" ? () => !!player.current?.isPlaying() : undefined,
              onUpdate: (u) => setLive((p) => (p.status === u.status && p.onBreak === u.onBreak && p.growth === u.growth ? p : { status: u.status, onBreak: u.onBreak, growth: u.growth })),
            }} />
          <RoomPanel code={room} me={{ sessionId, status: live.status, onBreak: live.onBreak }} onCreated={enterRoom} onLeft={leaveRoom} />
        </div>
      </div>
    </div>
  );
}
