import React, { useState } from "react";
import {
  AlertBanner,
  Button,
  Button2,
  Button3,
  Field,
  InputText,
  SelectInput,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { cleanIpcError } from "../../../utils/errorUtils";
import { ModelPicker } from "../ModelPicker";
import { AiWindow } from "./AiWindow";
import { choiceNote, choiceOf, readChoice } from "./ownModels";
import { AnswerFields } from "./ThinkingField";
import {
  levelsOf,
  namesText,
  profileLine,
  usersText,
} from "./providerProfiles";

const failed = (err) =>
  cleanIpcError(err && err.message) || "That didn't save.";

/**
 * ProviderProfileWindow — make a provider profile, or change or delete one
 * (DASH-369; drawings 10: 2 and 3, 11: 10).
 *
 * @param {object|null} profile  the one to change; null for a new one
 * @param {object[]} profiles    every one, to use another when it's deleted
 * @param {(patch: object, to: object) => Promise<boolean>} onSave
 *   saves (to: useKeepQuestion's); false when the user went back at a question it asked
 * @param {element|null} over  that question, on top of this window
 */
export const ProviderProfileWindow = ({
  profile,
  profiles,
  models,
  servers,
  onSave,
  onClose,
  over = null,
}) => {
  const { muted } = useConfigTokens();
  const [name, setName] = useState(profile ? profile.name : "");
  const [model, setModel] = useState(
    profile ? choiceOf(profile.provider, profile.model) : "",
  );
  const [answers, setAnswers] = useState({
    thinking: profile ? profile.thinking : null,
    answerLength: profile ? profile.answerLength : null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const on = levelsOf(model, models, servers);
  const users = profile ? usersText(profile.usedBy) : "";
  const attempt = async (patch, to) => {
    setBusy(true);
    setError(null);
    try {
      if (await onSave(patch, to)) onClose();
      else setBusy(false);
    } catch (err) {
      setError(failed(err));
      setBusy(false);
    }
  };
  const save = () => {
    const picked = readChoice(model);
    attempt(
      {
        saveProfile: {
          ...(profile ? { id: profile.id } : {}),
          name: name.trim(),
          provider: picked.provider,
          model: picked.model,
          // One this model doesn't have isn't kept for another day.
          thinking: on.levels.includes(answers.thinking)
            ? answers.thinking
            : null,
          answerLength: answers.answerLength || "normal",
        },
      },
      { what: name.trim(), model: picked.model },
    );
  };

  if (deleting) {
    return (
      <DeleteProfile
        profile={profile}
        others={profiles.filter((p) => p.id !== profile.id)}
        models={models}
        servers={servers}
        onDelete={(to) => {
          const next = profiles.find((p) => p.id === to);
          attempt(
            { removeProfile: { id: profile.id, to } },
            next
              ? { what: next.name, model: next.model }
              : { what: profile.name },
          );
        }}
        error={error}
        busy={busy}
        over={over}
        onCancel={() => {
          setError(null);
          setDeleting(false);
        }}
      />
    );
  }

  const title = profile ? "Edit provider profile" : "New provider profile";
  return (
    <AiWindow
      title={title}
      testId="provider-profile-window"
      onClose={onClose}
      over={over}
      footer={
        <>
          {profile ? (
            <Button3
              title="Delete provider profile…"
              size="sm"
              danger="text"
              onClick={() => setDeleting(true)}
            />
          ) : null}
          <span className="flex-1" />
          <Button2 title="Cancel" onClick={onClose} />
          <Button
            title={busy ? "Saving…" : "Save"}
            disabled={busy || !name.trim() || !model}
            onClick={save}
          />
        </>
      }
    >
      <Field label="Name">
        <InputText
          ariaLabel="Name"
          value={name}
          onChange={setName}
          placeholder="Lightweight Free"
        />
      </Field>
      <Field
        label="Model"
        hint={model ? choiceNote(model, models) : undefined}
        hintBelow
      >
        <ModelPicker
          ariaLabel="Model"
          singleLine
          models={models}
          servers={servers}
          value={model}
          onChange={setModel}
          first={model ? [] : [{ value: "", label: "Choose a model" }]}
        />
      </Field>
      <AnswerFields
        on={model ? on : { levels: [], why: "Choose a model first." }}
        rows={[answers]}
        onThinking={(thinking) => setAnswers((a) => ({ ...a, thinking }))}
        onLength={(answerLength) => setAnswers((a) => ({ ...a, answerLength }))}
      />
      {users ? (
        <span className={`text-sm ${muted}`}>
          Used by {users}.{" "}
          {profile.usedBy.length === 1
            ? "It changes when you save."
            : "They all change when you save."}
        </span>
      ) : null}
      {error ? (
        <AlertBanner variant="error" size="compact" message={error} />
      ) : null}
    </AiWindow>
  );
};

/** "Delete Deep work?" and what its bots use instead. */
const DeleteProfile = ({
  profile,
  others,
  models,
  servers,
  onDelete,
  error,
  busy,
  onCancel,
  over,
}) => {
  const { muted, strong } = useConfigTokens();
  const [to, setTo] = useState("own");
  const used = profile.usedBy || [];
  return (
    <AiWindow
      title={`Delete ${profile.name}?`}
      testId="profile-delete"
      onClose={onCancel}
      over={over}
      footer={
        <>
          <Button2 title="Cancel" onClick={onCancel} />
          <Button
            title="Delete"
            danger
            disabled={busy}
            onClick={() => onDelete(to)}
          />
        </>
      }
    >
      <span className={`text-sm ${strong}`}>
        {used.length
          ? `${usersText(used)} ${used.length === 1 ? "uses" : "use"} it: ${namesText(used.map((u) => u.name))}.`
          : "Nothing uses it."}
      </span>
      {used.length ? (
        <Field label="What should they use instead?">
          <SelectInput
            ariaLabel="What should they use instead?"
            value={to}
            onChange={setTo}
            singleLine
            options={[
              {
                value: "own",
                label: "Keep the same settings as their own",
                description: profileLine(profile, models, servers),
              },
              ...others.map((p) => ({
                value: p.id,
                label: p.name,
                description: profileLine(p, models, servers),
              })),
            ]}
          />
        </Field>
      ) : null}
      {error ? (
        <AlertBanner variant="error" size="compact" message={error} />
      ) : null}
      {used.length ? null : (
        <span className={`text-xs ${muted}`}>This can&apos;t be undone.</span>
      )}
    </AiWindow>
  );
};
