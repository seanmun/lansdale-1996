import { useCallback, useEffect, useRef, useState } from "react";
import { sfx } from "./game/audio";
import { Game } from "./game/Game";
import { describeJoinError, joinRoom } from "./net/connect";
import { SoloRoom } from "./net/solo";
import { GameCanvas } from "./scene/GameCanvas";
import { Hud } from "./ui/Hud";
import { Lobby } from "./ui/Lobby";

declare global {
  interface Window {
    /** The running session, exposed for debugging and the end-to-end tests. */
    __lansdale?: Game;
  }
}

/** Passed as the room code to play alone, with the game running entirely in the browser. */
const SOLO = "\u0000solo";

function setRoomInUrl(code: string | null) {
  const url = new URL(location.href);
  if (code) url.searchParams.set("room", code);
  else url.searchParams.delete("room");
  history.replaceState(null, "", url);
}

export function App() {
  const [game, setGame] = useState<Game | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = useRef<Game | null>(null);
  const initialCode = useRef(new URLSearchParams(location.search).get("room"));

  const leave = useCallback((message = "") => {
    current.current?.dispose();
    current.current = null;
    delete window.__lansdale;
    setGame(null);
    setError(message);
  }, []);

  const join = useCallback(
    async (name: string, code: string | null) => {
      sfx.resume(); // browsers only allow audio to start from a user gesture
      setBusy(true);
      setError("");
      try {
        const world = new URLSearchParams(location.search).get("world");
        const solo = code === SOLO;
        const room = solo ? new SoloRoom(name, world) : await joinRoom(name, code, world);
        const next = new Game(room as unknown as ConstructorParameters<typeof Game>[0]);
        next.onClosed = (message) => leave(message);
        await next.ready;
        current.current = next;
        window.__lansdale = next;
        if (!solo) {
          initialCode.current = room.roomId;
          setRoomInUrl(room.roomId);
        }
        setGame(next);
      } catch (e) {
        setError(describeJoinError(e));
      } finally {
        setBusy(false);
      }
    },
    [leave],
  );

  // With no invite link, skip the lobby: one player, straight into the game.
  // Multiplayer is behind ?room=CODE or ?lobby.
  const params = new URLSearchParams(location.search);
  const wantsLobby = params.has("room") || params.has("lobby");
  const started = useRef(false);
  useEffect(() => {
    if (wantsLobby || started.current) return;
    started.current = true;
    void join("Sean", SOLO);
  }, [join, wantsLobby]);

  // The solo game starts without a click, and browsers only start audio from one.
  useEffect(() => {
    const wake = () => sfx.resume();
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    };
  }, []);

  // Leave cleanly when the tab closes so others do not see a "reconnecting" ghost for 20 s.
  useEffect(() => {
    const onHide = () => current.current?.dispose();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  if (!game && !wantsLobby && !error) return <div className="lobby" />;
  if (!game) return <Lobby initialCode={initialCode.current} busy={busy} error={error} onJoin={join} />;
  return (
    <div className="game">
      <GameCanvas game={game} />
      <Hud game={game} onLeave={() => leave()} />
    </div>
  );
}
