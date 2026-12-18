import React, { useContext, useState } from "react";
import { AlertBanner, Card } from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import { McpCatalogDetail } from "../../Settings/details/McpCatalogDetail";
import { NewApiKeyProvider } from "../../Settings/details/NewApiKeyProvider";
import { WebSocketProviderForm } from "../../Settings/details/WebSocketProviderForm";
import { saveMcpProvider } from "../../../utils/saveMcpProvider";

/**
 * ConnectAccount — Connections' **+ Connect a <service> account** (DASH-335,
 * screen map mark 36): the service's own setup, right on the page, the same
 * as Settings › Providers & tools › New provider (no other form). An MCP
 * service opens its catalog setup at Configure (McpCatalogDetail: its
 * credential fields or its browser sign-in, then Test & Tools, where the
 * ticked tools are all it may use); an API key its key form; a socket its
 * WebSocket form. Saved the same way, so the new account is pickable
 * everywhere at once.
 *
 * @param {{ type, label, providerClass }} svc  a Connections service
 * @param {(name: string) => void} onDone  the new account's name, once saved
 * @param {() => void} onCancel
 */
export function ConnectAccount({ svc, onDone, onCancel }) {
  const app = useContext(AppContext) || {};
  const [error, setError] = useState(null);
  const dashApi = app.dashApi;
  const appId = app.credentials && app.credentials.appId;

  const saved = (name) => {
    setError(null);
    if (typeof app.refreshProviders === "function") app.refreshProviders();
    onDone(name);
  };
  const failed = (err) =>
    setError(
      `Couldn't save the account: ${(err && err.message) || String(err)}`,
    );
  // dashApi.saveProvider as a promise (the callback form).
  const save = (name, data) =>
    new Promise((resolve, reject) => {
      if (!dashApi || !appId) {
        reject(new Error("Accounts can't be saved here."));
        return;
      }
      dashApi.saveProvider(
        appId,
        name,
        data,
        () => resolve(name),
        (_e, err) =>
          reject(err instanceof Error ? err : new Error(String(err || ""))),
      );
    });

  let setup;
  if (svc.providerClass === "credential") {
    setup = (
      <NewApiKeyProvider
        initialType={svc.type}
        onCreate={({ name, type, credentials }) =>
          save(name, { providerType: type, credentials })
            .then((n) => {
              saved(n);
              return true;
            })
            .catch((err) => {
              failed(err);
              return false;
            })
        }
        onCancel={onCancel}
      />
    );
  } else if (svc.providerClass === "websocket") {
    setup = (
      <WebSocketProviderForm
        onSave={(name, wsConfig, credentials) =>
          save(name, {
            providerType: "websocket",
            credentials,
            providerClass: "websocket",
            wsConfig,
          })
            .then(saved)
            .catch(failed)
        }
        onCancel={onCancel}
      />
    );
  } else {
    setup = (
      <McpCatalogDetail
        initialSelectedId={svc.type}
        onSave={(name, type, credentials, mcpConfig, allowedTools) =>
          saveMcpProvider({
            dashApi,
            appId,
            providers: app.providers || {},
            name,
            type,
            credentials,
            mcpConfig,
            allowedTools,
          })
            .then((r) => saved(r.name))
            .catch(failed)
        }
        onCancel={onCancel}
      />
    );
  }

  return (
    <Card variant="outline" padding="px-4 py-3" testId="connect-account">
      {error ? (
        <div className="mb-3">
          <AlertBanner variant="error" size="compact" message={error} />
        </div>
      ) : null}
      {setup}
    </Card>
  );
}

export default ConnectAccount;
