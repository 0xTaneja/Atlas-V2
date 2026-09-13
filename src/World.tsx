import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  Expand,
  HelpCircle,
  Map,
  MapPin,
  Navigation,
  Pause,
  Play,
  Settings2,
  Users,
  X,
} from "lucide-react";
import type { Activity, Snapshot } from "../shared/model";
import type { CampusScene, WorldData, WorldState } from "./world/CampusScene";
import { HEIGHT, WIDTH, ROOMS, SPAWN } from "./world/layout";

export interface WorldHandle {
  focus: (id: string) => void;
  focusCurator: (id: string) => void;
  visit: (id: string) => void;
  zoom: (direction: number) => void;
  home: () => void;
  overview: () => void;
  follow: () => void;
}
interface Props {
  snapshot: Snapshot;
  events: Activity[];
  selectedSpace?: string;
  selectedCurator?: string;
  kind: string;
  blocked: boolean;
  onSpace: (id: string, tab?: "activity" | "curators" | "proposals") => void;
  onCurator: (id: string) => void;
}
const initialState: WorldState = {
  ready: false,
  roomId: null,
  following: true,
  zoom: 1,
  moving: false,
  x: SPAWN.x,
  y: SPAWN.y,
  camera: { x: 0, y: 0, w: 1500, h: 900 },
  hint: "",
  actors: 0,
};
function preference(key: string, fallback: boolean) {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? fallback : saved === "true";
  } catch {
    return fallback;
  }
}

export default forwardRef<WorldHandle, Props>(function World(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<CampusScene | null>(null);
  const [state, setState] = useState(initialState);
  const [failure, setFailure] = useState("");
  const [help, setHelp] = useState(false);
  const [settings, setSettings] = useState(false);
  const [mapOpen, setMapOpen] = useState(true);
  const [ambient, setAmbient] = useState(() =>
    preference("atlas:ambient", true),
  );
  const [names, setNames] = useState(() => preference("atlas:names", true));
  const [reducedMotion, setReducedMotion] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [stick, setStick] = useState({ x: 0, y: 0 });
  const latest = useRef(props);
  latest.current = props;
  const model = useRef<WorldData>({ ...props, ambient, names, reducedMotion });
  model.current = { ...props, ambient, names, reducedMotion };
  useImperativeHandle(
    ref,
    () => ({
      focus: (id) => scene.current?.focus(id),
      focusCurator: (id) => scene.current?.focusCurator(id),
      visit: (id) => scene.current?.visit(id),
      zoom: (d) => scene.current?.zoom(d),
      home: () => scene.current?.home(),
      overview: () => scene.current?.overview(),
      follow: () => scene.current?.follow(),
    }),
    [],
  );
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReducedMotion(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    let gone = false;
    let game: import("phaser").Game | undefined;
    void Promise.all([import("phaser"), import("./world/CampusScene")])
      .then(([{ default: Phaser }, { CampusScene }]) => {
        if (gone || !host.current) return;
        const world = new CampusScene(model.current, {
          state: (s) => {
            if (!gone)
              setState((previous) =>
                JSON.stringify(previous) === JSON.stringify(s) ? previous : s,
              );
          },
          space: (id, tab) => latest.current.onSpace(id, tab),
          curator: (id) => latest.current.onCurator(id),
          failure: (message) => {
            if (!gone) setFailure(message);
          },
        });
        scene.current = world;
        // Software WebGL can be much slower than Canvas on remote desktops/WSL.
        // Keep hardware WebGL where available; use Phaser's Canvas renderer otherwise.
        let renderer = Phaser.CANVAS;
        try {
          const probe = document.createElement("canvas");
          const gl = probe.getContext("webgl2");
          if (gl) {
            const extension = gl.getExtension("WEBGL_debug_renderer_info");
            const name = extension
              ? String(gl.getParameter(extension.UNMASKED_RENDERER_WEBGL))
              : "";
            if (!/swiftshader|llvmpipe|software|softpipe/i.test(name))
              renderer = Phaser.AUTO;
            gl.getExtension("WEBGL_lose_context")?.loseContext();
          }
        } catch {}
        host.current.dataset.renderer =
          renderer === Phaser.CANVAS ? "canvas" : "webgl";
        // Avoid routing Canvas through the same software GPU we just detected.
        const softwareCanvas =
          renderer === Phaser.CANVAS
            ? document.createElement("canvas")
            : undefined;
        const softwareContext = softwareCanvas?.getContext("2d", {
          alpha: false,
          willReadFrequently: true,
        });
        game = new Phaser.Game({
          type: renderer,
          ...(softwareCanvas && softwareContext
            ? { canvas: softwareCanvas, context: softwareContext }
            : {}),
          parent: host.current,
          backgroundColor: "#eee7dd",
          scene: [world],
          scale: {
            mode: Phaser.Scale.RESIZE,
            width: host.current.clientWidth,
            height: host.current.clientHeight,
          },
          render: { antialias: true, roundPixels: true },
          fps: { target: 60 },
          input: { activePointers: 3 },
          banner: false,
          audio: { noAudio: true },
        });
        game.canvas.setAttribute(
          "aria-label",
          "Atlas campus: use WASD or arrow keys to walk; click open floor to navigate",
        );
        game.canvas.setAttribute("role", "img");
        if (import.meta.env.DEV)
          (window as unknown as { __atlasWorld?: CampusScene }).__atlasWorld =
            world;
      })
      .catch((e) =>
        setFailure(`The world could not start: ${(e as Error).message}`),
      );
    return () => {
      gone = true;
      game?.destroy(true);
      scene.current = null;
      if (import.meta.env.DEV)
        delete (window as unknown as { __atlasWorld?: CampusScene })
          .__atlasWorld;
    };
  }, []);
  useEffect(() => {
    scene.current?.setModel(model.current);
  }, [
    props.snapshot,
    props.events,
    props.kind,
    props.selectedSpace,
    props.selectedCurator,
    props.blocked,
    ambient,
    names,
    reducedMotion,
  ]);
  useEffect(() => {
    try {
      localStorage.setItem("atlas:ambient", String(ambient));
      localStorage.setItem("atlas:names", String(names));
    } catch {}
  }, [ambient, names]);
  const room = ROOMS.find((r) => r.id === state.roomId);
  const roster = room
    ? new Set(
        props.snapshot.memberships
          .filter((m) => m.spaceId === room.id)
          .map((m) => m.accountId),
      ).size
    : props.snapshot.curators.length;
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setFailure(
        "Your browser did not allow fullscreen. The campus still fills this window.",
      );
    }
  };
  return (
    <>
      <div ref={host} className="world phaser-world" data-ready={state.ready} />
      {!state.ready && !failure && (
        <div className="campus-loading" role="status">
          <Compass className="spin" size={28} />
          <b>Opening the knowledge campus</b>
          <span>15 spaces. A world of contributions.</span>
        </div>
      )}
      {failure && (
        <div className="campus-error" role="alert">
          <p>{failure}</p>
          <button onClick={() => location.reload()}>Reload world</button>
          <button
            onClick={() => setFailure("")}
            aria-label="Dismiss world notice"
          >
            <X size={16} />
          </button>
        </div>
      )}
      <div
        className={`campus-location ${props.blocked ? "world-ui-muted" : ""}`}
      >
        <span
          className="location-symbol"
          style={{ background: room ? `${room.color}44` : undefined }}
        >
          <MapPin size={18} />
        </span>
        <div>
          <small>
            {room
              ? `${room.kind === "dataset" ? "DATASET COMMONS" : "CANONICAL SPACE"} · ${String(room.index + 1).padStart(2, "0")}`
              : "WELCOME TO ATLAS"}
          </small>
          <b>{room?.name ?? "The knowledge commons"}</b>
        </div>
        <span className="location-divider" />
        <span className="location-roster">
          <Users size={14} />
          {roster.toLocaleString()}
          <small>{room ? "accounts" : "curator records"}</small>
        </span>
        {room && (
          <button
            onClick={() => props.onSpace(room.id)}
            aria-label={`Open ${room.name} details`}
          >
            <ArrowRight size={17} />
          </button>
        )}
      </div>
      <div className="world-action-bar">
        <button
          className={state.following ? "selected" : ""}
          onClick={() => scene.current?.follow()}
          title="Follow your explorer (Space)"
        >
          <Navigation size={16} />
          <span>{state.following ? "Exploring" : "Find me"}</span>
        </button>
        <span className="world-action-divider" />
        <label className="travel-select">
          <MapPin size={15} />
          <select
            aria-label="Travel to a space"
            value=""
            onChange={(e) => scene.current?.visit(e.target.value)}
          >
            <option value="" disabled>
              Go to a space
            </option>
            {ROOMS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={() => scene.current?.overview()}
          title="Campus overview"
          aria-label="Campus overview"
        >
          <Map size={17} />
        </button>
        <button
          onClick={() => setSettings(!settings)}
          aria-label="World settings"
          aria-expanded={settings}
        >
          <Settings2 size={17} />
        </button>
        <button
          onClick={() => setHelp(!help)}
          aria-label="World controls"
          aria-expanded={help}
        >
          <HelpCircle size={17} />
        </button>
        <button onClick={fullscreen} aria-label="Toggle fullscreen">
          <Expand size={17} />
        </button>
      </div>
      {settings && (
        <section className="world-popover" aria-label="World settings">
          <header>
            <b>Make yourself at home</b>
            <button
              onClick={() => setSettings(false)}
              aria-label="Close world settings"
            >
              <X size={17} />
            </button>
          </header>
          <label>
            <span>
              Curator movement
              <small>Ambient animation, independent of Geo records</small>
            </span>
            <input
              type="checkbox"
              checked={ambient}
              disabled={reducedMotion}
              onChange={(e) => setAmbient(e.target.checked)}
            />
          </label>
          <label>
            <span>
              Character names
              <small>Selected curators always show their name</small>
            </span>
            <input
              type="checkbox"
              checked={names}
              onChange={(e) => setNames(e.target.checked)}
            />
          </label>
          {reducedMotion && (
            <p>
              Your device’s reduced-motion setting pauses ambient movement and
              walking animations.
            </p>
          )}
        </section>
      )}
      {help && (
        <section
          className="world-popover controls-popover"
          aria-label="Campus controls"
        >
          <header>
            <b>Your way around Atlas</b>
            <button
              onClick={() => setHelp(false)}
              aria-label="Close world controls"
            >
              <X size={17} />
            </button>
          </header>
          <dl>
            <dt>
              <kbd>W A S D</kbd> / arrows
            </dt>
            <dd>Walk your explorer</dd>
            <dt>Click open floor</dt>
            <dd>Walk there using a clear route</dd>
            <dt>Drag / scroll</dt>
            <dd>Look around / zoom</dd>
            <dt>
              <kbd>E</kbd>
            </dt>
            <dd>Use a nearby board or terminal</dd>
            <dt>
              <kbd>Space</kbd>
            </dt>
            <dd>Follow your explorer</dd>
            <dt>
              <kbd>Esc</kbd>
            </dt>
            <dd>Stop walking</dd>
          </dl>
          <p>
            Curator characters are visual representations. Their movement does
            not indicate live presence. Open profiles for observed Geo activity.
          </p>
        </section>
      )}
      {state.hint && !props.blocked && (
        <div className="interaction-hint" role="status">
          {state.hint}
        </div>
      )}
      <div className="world-motion-note">
        <button
          onClick={() => setAmbient(!ambient)}
          disabled={reducedMotion}
          title={ambient ? "Pause curator movement" : "Resume curator movement"}
          aria-label={
            ambient ? "Pause curator movement" : "Resume curator movement"
          }
        >
          {ambient && !reducedMotion ? <Pause size={11} /> : <Play size={11} />}
        </button>
        <span>
          Curator animation{!ambient || reducedMotion ? " paused" : ""} ·
          activity evidence in profiles
        </span>
      </div>
      <aside
        className={`campus-minimap ${mapOpen ? "" : "collapsed"}`}
        aria-label="Campus map"
      >
        <button
          className="minimap-heading"
          onClick={() => setMapOpen(!mapOpen)}
          aria-expanded={mapOpen}
        >
          <span>
            <Compass size={13} />
            THE CAMPUS
          </span>
          <span>{mapOpen ? "−" : "+"}</span>
        </button>
        {mapOpen && (
          <>
            <svg
              viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
              role="group"
              aria-label="Navigate the 15 spaces"
            >
              <rect x="0" y="0" width={WIDTH} height={HEIGHT} fill="#eee8df" />
              {ROOMS.map((r) => (
                <g
                  key={r.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Locate ${r.name}`}
                  onClick={() => scene.current?.focus(r.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      scene.current?.focus(r.id);
                    }
                  }}
                >
                  <title>{r.name}</title>
                  <rect
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    rx="35"
                    fill={r.color}
                    opacity={
                      props.kind !== "all" && r.kind !== props.kind
                        ? 0.25
                        : 0.75
                    }
                    stroke={room?.id === r.id ? "#514483" : "#ffffff"}
                    strokeWidth={room?.id === r.id ? 28 : 12}
                  />
                  <text
                    x={r.center.x}
                    y={r.center.y}
                    textAnchor="middle"
                    fontSize="155"
                    fontFamily="DM Sans"
                    fill="#514d61"
                  >
                    {r.index + 1}
                  </text>
                </g>
              ))}
              <rect
                x={state.camera.x}
                y={state.camera.y}
                width={state.camera.w}
                height={state.camera.h}
                fill="#ffffff12"
                stroke="#6b609c"
                strokeWidth="25"
                pointerEvents="none"
              />
              <circle
                cx={state.x}
                cy={state.y}
                r="50"
                fill="#6452a8"
                stroke="#ffffff"
                strokeWidth="20"
                pointerEvents="none"
              />
            </svg>
            <footer>
              <span>
                <i />
                You
              </span>
              <span>15 connected spaces</span>
            </footer>
          </>
        )}
      </aside>
      <div
        className="touch-joystick"
        role="group"
        aria-label="Explorer movement controls"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const b = e.currentTarget.getBoundingClientRect();
          const dx = e.clientX - b.x - b.width / 2,
            dy = e.clientY - b.y - b.height / 2;
          const d = Math.max(30, Math.hypot(dx, dy));
          setStick({ x: (dx / d) * 27, y: (dy / d) * 27 });
          scene.current?.setJoystick(dx / d, dy / d);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const b = e.currentTarget.getBoundingClientRect();
          const dx = e.clientX - b.x - b.width / 2,
            dy = e.clientY - b.y - b.height / 2;
          const d = Math.max(30, Math.hypot(dx, dy));
          setStick({ x: (dx / d) * 27, y: (dy / d) * 27 });
          scene.current?.setJoystick(dx / d, dy / d);
        }}
        onPointerUp={() => {
          setStick({ x: 0, y: 0 });
          scene.current?.setJoystick(0, 0);
        }}
        onPointerCancel={() => {
          setStick({ x: 0, y: 0 });
          scene.current?.setJoystick(0, 0);
        }}
      >
        <ArrowUp className="stick-up" size={12} />
        <ArrowDown className="stick-down" size={12} />
        <ArrowLeft className="stick-left" size={12} />
        <ArrowRight className="stick-right" size={12} />
        <span style={{ transform: `translate(${stick.x}px,${stick.y}px)` }} />
      </div>
    </>
  );
});
