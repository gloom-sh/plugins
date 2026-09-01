import { describe, expect, test } from "bun:test";

import { classifySpecifier } from "./validate";

/**
 * `targets` decides whether a plugin is offered to browser users at
 * term.gloom.sh, so a wrong answer here is a broken install rather than a
 * cosmetic label. The interesting cases are all about which module names imply
 * a runtime that does not exist in a browser.
 */
describe("classifySpecifier", () => {
  test("flags node builtins in both bare and prefixed form", () => {
    expect(classifySpecifier("net", false)).toBe("net");
    expect(classifySpecifier("node:net", false)).toBe("net");
    expect(classifySpecifier("fs/promises", false)).toBe("fs/promises");
  });

  test("treats bun: APIs as non-web outside tests", () => {
    expect(classifySpecifier("bun:sqlite", false)).toBe("bun:sqlite");
    expect(classifySpecifier("bun:test", false)).toBe("bun:test");
  });

  test("ignores everything inside a test file, which never reaches a renderer", () => {
    expect(classifySpecifier("bun:test", true)).toBeNull();
    expect(classifySpecifier("bun:sqlite", true)).toBeNull();
    // A plugin whose only filesystem use is in a test still runs on the web.
    expect(classifySpecifier("fs", true)).toBeNull();
  });

  test("allows the host API, react, and ordinary npm packages", () => {
    expect(classifySpecifier("gloomberb/ui", false)).toBeNull();
    expect(classifySpecifier("react", false)).toBeNull();
    expect(classifySpecifier("react/jsx-runtime", false)).toBeNull();
    expect(classifySpecifier("rxjs", false)).toBeNull();
  });

  test("does not mistake a package whose name starts with a builtin", () => {
    expect(classifySpecifier("path-browserify", false)).toBeNull();
    expect(classifySpecifier("process-warning", false)).toBeNull();
  });
});
