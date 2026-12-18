import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { LeadReplies } from "./LeadReplies";

describe("LeadReplies (DASH-330)", () => {
  it("each reply is a button that sends it", () => {
    const onSend = jest.fn();
    render(
      <LeadReplies replies={["Queue after #12", "Tonight"]} onSend={onSend} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Tonight" }));
    expect(onSend).toHaveBeenCalledWith("Tonight");
  });
  it("nothing without replies", () => {
    const { container } = render(<LeadReplies replies={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
