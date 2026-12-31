import React, { useCallback, useContext, useRef, useState } from "react";
import { Button, Button2 } from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { AiWindow } from "./AiWindow";
import { keepText } from "./providerProfiles";

/**
 * useKeepQuestion — save a change to the AI settings; when some bots can't
 * follow it, ask first whether they stay on what they use now (DASH-369;
 * drawing 11: 9).
 *
 * @param {(patch: object) => Promise} save
 * @returns {{ saveAsking: (patch, to) => Promise<boolean>,
 *   question: element|null }}
 *   saveAsking: false when the user went back, and nothing was saved. `to`:
 *   { what, model, changes }: keepText()'s, and how many bots the change is for
 */
export function useKeepQuestion(save) {
  const { credentials } = useContext(AppContext) || {};
  const appId = (credentials && credentials.appId) || null;
  const { muted, strong } = useConfigTokens();
  const [asked, setAsked] = useState(null);
  const answer = useRef(null);

  const saveAsking = useCallback(
    async (patch, { what, model, changes = 0 }) => {
      const api = window.mainApi && window.mainApi.aiProviders;
      const res =
        api && api.fits && appId
          ? await api.fits(appId, { change: patch })
          : null;
      // A change that's wrong in itself: the save says what.
      const stuck = (res && res.ok && res.cantFollow) || [];
      if (!stuck.length) {
        await save(patch);
        return true;
      }
      const yes = await new Promise((resolve) => {
        answer.current = resolve;
        setAsked(
          keepText(stuck, { what, model, others: changes - stuck.length }),
        );
      });
      setAsked(null);
      if (yes) await save({ ...patch, keep: true });
      return yes;
    },
    [appId, save],
  );

  const reply = (yes) => answer.current && answer.current(yes);
  const question = asked ? (
    <AiWindow
      title={asked.title}
      testId="ai-keep-bots"
      onClose={() => reply(false)}
      footer={
        <>
          <Button2 title="Cancel" onClick={() => reply(false)} />
          <Button title={asked.confirm} onClick={() => reply(true)} />
        </>
      }
    >
      <div className="flex flex-col gap-2 text-sm">
        {asked.why.map((line) => (
          <span key={line} className={strong}>
            {line}
          </span>
        ))}
        <span className={muted}>{asked.ask}</span>
      </div>
    </AiWindow>
  ) : null;
  return { saveAsking, question };
}
