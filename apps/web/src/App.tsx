import { useCallback, useEffect, useRef, useState } from "react";
import { CHARACTERS } from "@lansdale/shared";
import { sfx } from "./game/audio";
import { Game } from "./game/Game";
import { painted } from "./game/loading";
import { describeJoinError, joinRoom, wakeServer } from "./net/connect";
import { SoloRoom } from "./net/solo";
import { GameCanvas } from "./scene/GameCanvas";
import { Hud } from "./ui/Hud";
import { LoadingScreen, type LoadingStep } from "./ui/LoadingScreen";
import { TitleCard } from "./ui/TitleCard";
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
  /** What the loading screen is waiting on, or null when there is nothing to wait for. */
  const [loading, setLoading] = useState<{ step: LoadingStep; character: string } | null>(null);
  /** The opening title card goes up over the first finished picture of each game. */
  const [titled, setTitled] = useState<Game | null>(null);
  const shown = useCallback(() => {
    setLoading(null);
    setTitled(current.current);
  }, []);
  const [error, setError] = useState("");
  const current = useRef<Game | null>(null);
  const initialCode = useRef(new URLSearchParams(location.search).get("room"));

  const leave = useCallback((message = "") => {
    current.current?.dispose();
    current.current = null;
    delete window.__lansdale;
    setGame(null);
    setLoading(null);
    setError(message);
  }, []);

  const join = useCallback(
    // `code` is a room code, null for a new room, or undefined to play alone in the browser.
    async (name: string, character: string, code: string | null | undefined) => {
      sfx.resume(); // browsers only allow audio to start from a user gesture
      const solo = code === undefined;
      setLoading({ step: solo ? "world" : "room", character });
      setError("");
      try {
        const world = new URLSearchParams(location.search).get("world");
        await painted();
        const room = solo ? new SoloRoom(name, world, character) : await joinRoom(name, character, code, world);
        const next = new Game(room as unknown as ConstructorParameters<typeof Game>[0]);
        next.onClosed = (message) => leave(message);
        await next.ready;
        current.current = next;
        window.__lansdale = next;
        if (!solo) {
          initialCode.current = room.roomId;
          setRoomInUrl(room.roomId);
        }
        setLoading({ step: "world", character });
        await painted(); // building the scene holds the browser up, so get the new text on screen first
        if (current.current === next) setGame(next); // unless the room closed meanwhile
      } catch (e) {
        setLoading(null);
        setError(describeJoinError(e));
      }
    },
    [leave],
  );

  // Everyone starts in the lobby, to pick a character. ?solo skips it: one player, straight
  // into the game, as ?character= (Sean unless it says otherwise).
  const params = new URLSearchParams(location.search);
  const wantsLobby = !params.has("solo");
  const started = useRef(false);
  useEffect(() => {
    if (wantsLobby || started.current) return;
    started.current = true;
    const who = CHARACTERS.find((c) => c.id === params.get("character")) ?? CHARACTERS[0];
    void join(who.name, who.id, undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [join, wantsLobby]);

  useEffect(() => {
    if (wantsLobby) wakeServer();
  }, [wantsLobby]);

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

  const cover = loading && <LoadingScreen step={loading.step} character={loading.character} />;
  // ?solo has nothing to show before the loading screen comes up.
  if (!game && !wantsLobby && !error) return cover ?? <div className="lobby" />;
  if (!game) {
    return (
      <>
        <Lobby initialCode={initialCode.current} busy={loading !== null} error={error} onJoin={join} />
        {cover}
      </>
    );
  }
  return (
    <div className="game">
      <GameCanvas game={game} onShown={shown} />
      <Hud game={game} onLeave={() => leave()} />
      {titled === game && <TitleCard key={game.room.roomId} />}
      {cover}
    </div>
  );
}
