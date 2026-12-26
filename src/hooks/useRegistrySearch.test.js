import React from "react";
import { render, waitFor } from "@testing-library/react";
import { useRegistrySearch } from "./useRegistrySearch";

test("only asks for widget packages: a dashboard lists widgets too", async () => {
  const search = jest.fn().mockResolvedValue({ packages: [] });
  window.mainApi = { registry: { search } };
  const Uses = () => {
    useRegistrySearch();
    return null;
  };
  render(<Uses />);
  await waitFor(() => expect(search).toHaveBeenCalled());
  expect(search.mock.calls[0][1]).toMatchObject({ type: "widget" });
  delete window.mainApi;
});
