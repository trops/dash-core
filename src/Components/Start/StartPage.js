import React, { useEffect, useState } from "react";
import { EmptyState } from "@trops/dash-react";
import { FirstScreen } from "./FirstScreen";
import { HomeScreen } from "./HomeScreen";
import { START_CSS } from "./startCss";
import { useAiReady } from "./useAiReady";

const Home = ({ workspaces, onOpen, onViewMore }) => {
  const { ready } = useAiReady();
  const [recents, setRecents] = useState([]);
  const [bots, setBots] = useState([]);
  useEffect(() => {
    let live = true;
    const api = window.mainApi || {};
    const read = (ask, set) =>
      Promise.resolve(ask)
        .then((list) => live && Array.isArray(list) && set(list))
        .catch(() => {});
    if (api.session && api.session.getRecents)
      read(api.session.getRecents(), setRecents);
    if (api.bots && api.bots.list) read(api.bots.list(), setBots);
    return () => {
      live = false;
    };
  }, []);
  return (
    <HomeScreen
      workspaces={workspaces}
      recents={recents}
      bots={bots}
      ready={ready}
      onOpen={onOpen}
      onViewMore={onViewMore}
    />
  );
};

/**
 * StartPage — the main area with no dashboard open (first-screen PRD): the
 * first screen until there's a dashboard, then the home screen. Nothing
 * until the dashboards have loaded, so neither flashes up for the other.
 *
 * @param {boolean} loaded
 * @param {boolean} failed  they couldn't be read: never the first screen then
 * @param {object[]} workspaces
 * @param {(workspace: object) => void} onOpen
 * @param {(page: "dashboards"|"jobs") => void} onViewMore  all of them, in
 *   Settings
 */
export const StartPage = ({
  loaded,
  failed = false,
  workspaces,
  onOpen,
  onViewMore,
}) => (
  <div className="dash-start" data-testid="start-page">
    <style>{START_CSS}</style>
    {failed ? (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          title="Your dashboards couldn't be loaded"
          description="Quit Dash and open it again."
        />
      </div>
    ) : !loaded ? null : workspaces.length ? (
      <Home workspaces={workspaces} onOpen={onOpen} onViewMore={onViewMore} />
    ) : (
      <FirstScreen />
    )}
  </div>
);
