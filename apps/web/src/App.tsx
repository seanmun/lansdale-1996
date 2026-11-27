import { useCallback, useEffect, useRef, useState } from "react";
import { sfx } from "./game/audio";
import { Game } from "./game/Game";
import { describeJoinError, joinRoom } from "./net/connect";
import { GameCanvas } from "./scene/GameCanvas";
import { Hud } from "./ui/Hud";
import { Lobby } from "./ui/Lobby";

declare global {
  interface Window {
    /** The running session, exposed for debugging and the end-to-end tests. */
    __lansdale?: Game;
  }
}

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
        const room = await joinRoom(name, code, new URLSearchParams(location.search).get("world"));
        const next = new Game(room as ConstructorParameters<typeof Game>[0]);
        next.onClosed = (message) => leave(message);
        await next.ready;
        current.current = next;
        window.__lansdale = next;
        initialCode.current = room.roomId;
        setRoomInUrl(room.roomId);
        setGame(next);
      } catch (e) {
        setError(describeJoinError(e));
      } finally {
        setBusy(false);
      }
    },
    [leave],
  );

  // Leave cleanly when the tab closes so others do not see a "reconnecting" ghost for 20 s.
  useEffect(() => {
    const onHide = () => current.current?.dispose();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  if (!game) return <Lobby initialCode={initialCode.current} busy={busy} error={error} onJoin={join} />;
  return (
    <div className="game">
      <GameCanvas game={game} />
      <Hud game={game} onLeave={() => leave()} />
    </div>
  );
}
