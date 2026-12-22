import { describe, expect, it } from "vitest";

import {
  rewriteWikilinks,
  type RewriteWikilinksContext,
} from "../../../src/core/render/rewrite-wikilinks.js";

function ctx(overrides: Partial<RewriteWikilinksContext> = {}): RewriteWikilinksContext {
  return {
    vaultName: "V",
    sourcePath: "Note.md",
    resolveLink: (target) => target,
    ...overrides,
  };
}

describe("rewriteWikilinks", () => {
  it("turns a wikilink into an obsidian:// markdown link", () => {
    expect(rewriteWikilinks("See [[Note]] here.", ctx())).toBe(
      "See [Note](obsidian://open?vault=V&file=Note) here.",
    );
  });

  it("keeps the alias and encodes target, heading and block", () => {
    expect(rewriteWikilinks("[[Folder/Sub|Show]]", ctx())).toBe(
      "[Show](obsidian://open?vault=V&file=Folder%2FSub)",
    );
    expect(rewriteWikilinks("[[Note#A heading]]", ctx())).toBe(
      "[Note#A heading](obsidian://open?vault=V&file=Note#A%20heading)",
    );
    expect(rewriteWikilinks("[[Note#^q-aaaa]]", ctx())).toBe(
      "[Note#^q-aaaa](obsidian://open?vault=V&file=Note#%5Eq-aaaa)",
    );
  });

  it("encodes the vault name", () => {
    const out = rewriteWikilinks("[[Note]]", ctx({ vaultName: "My Vault" }));
    expect(out).toBe("[Note](obsidian://open?vault=My%20Vault&file=Note)");
  });

  it("leaves unresolved, empty and embed links untouched", () => {
    expect(rewriteWikilinks("[[Ghost]]", ctx({ resolveLink: () => null }))).toBe("[[Ghost]]");
    expect(rewriteWikilinks("[[]]", ctx())).toBe("[[]]");
    expect(rewriteWikilinks("![[image.png]]", ctx())).toBe("![[image.png]]");
  });

  it("passes sourcePath to resolveLink", () => {
    const calls: Array<[string, string]> = [];
    rewriteWikilinks("[[Other]]", ctx({
      sourcePath: "Folder/Note.md",
      resolveLink: (target, src) => {
        calls.push([target, src]);
        return target;
      },
    }));
    expect(calls).toEqual([["Other", "Folder/Note.md"]]);
  });

  it("skips links in code, inline code and comments", () => {
    const input = "[[A]]\n```\n[[B]]\n```\n`[[C]]` <!-- [[D]] --> [[E]]";
    expect(rewriteWikilinks(input, ctx())).toBe(
      "[A](obsidian://open?vault=V&file=A)\n```\n[[B]]\n```\n`[[C]]` <!-- [[D]] --> [E](obsidian://open?vault=V&file=E)",
    );
  });
});
