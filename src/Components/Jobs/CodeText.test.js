import { codeText } from "./CodeText";

test("a line's bold shows as words, and its code keeps its asterisks", () => {
  expect(codeText("Press **Grant manually** here")).toBe(
    "Press Grant manually here",
  );
  const [words, code] = codeText("The **row** in `a**b**c`");
  expect(words.props.children).toBe("The row in ");
  expect(code.props.children).toBe("a**b**c");
  expect(codeText(null)).toBe(null);
});
