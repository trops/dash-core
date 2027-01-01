import React from "react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { EmbeddedPage, PageDrafts } from "../AppSettingsPage";
import { AccountSection } from "./AccountSection";
import { GeneralSection } from "./GeneralSection";

/**
 * Settings › Account & app (the Library board, DASH-317: "Sign-in, updates,
 * data folder"): the Account and General pages as one page, each its own part
 * under one title, with one Save / Discard. MCP Server has its own page
 * (DASH-372).
 */
export const AccountAppSection = ({
  authStatus,
  authProfile,
  onSignIn,
  onSignOut,
  onProfileUpdated,
}) => {
  const { strong } = useConfigTokens();
  return (
    <PageDrafts>
      <section
        aria-label="Account & app"
        data-testid="account-app-page"
        className={`flex-1 min-h-0 min-w-0 overflow-y-auto px-7 pt-5 pb-2 ${strong}`}
      >
        <h1 className="text-xl font-semibold mb-3">Account &amp; app</h1>
        <EmbeddedPage.Provider value={true}>
          <AccountSection
            authStatus={authStatus}
            authProfile={authProfile}
            onSignIn={onSignIn}
            onSignOut={onSignOut}
            onProfileUpdated={onProfileUpdated}
          />
          <GeneralSection />
        </EmbeddedPage.Provider>
      </section>
    </PageDrafts>
  );
};

export default AccountAppSection;
