import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Fixed-height DOM boxes keep these pagination tests independent of fonts.
class Box {
  constructor(tag, height = 0, attributes = {}) {
    this.tagName = tag.toUpperCase();
    this.height = height;
    this.attributes = { ...attributes };
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.classList = {
      contains: (name) => (this.attributes.class ?? "").split(" ").includes(name)
    };
  }
  get clientHeight() {
    return (
      this.height + this.children.reduce((sum, child) => sum + child.clientHeight, 0)
    );
  }
  appendChild(child) {
    child.remove();
    this.children.push(child);
    child.parent = this;
    return child;
  }
  removeChild(child) {
    this.children.splice(this.children.indexOf(child), 1);
    child.parent = null;
    return child;
  }
  remove() {
    this.parent?.removeChild(this);
  }
  replaceChildren(...children) {
    [...this.children].forEach((child) => child.remove());
    children.forEach((child) => this.appendChild(child));
  }
  matches(selector) {
    return selector.split(",").some((tag) => tag.trim().toUpperCase() === this.tagName);
  }
  hasAttribute(name) {
    return name in this.attributes;
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  cloneNode() {
    return new Box(this.tagName, this.height, this.attributes);
  }
}

const { outputText } = ts.transpileModule(
  readFileSync(new URL("../src/dom.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
);
const exports = {};
runInNewContext(outputText, {
  exports,
  document: { createElement: (tag) => new Box(tag) },
  window: { getComputedStyle: () => ({ marginTop: "0", marginBottom: "0" }) }
});
const { breakPage } = exports;
const size = { width: 210, height: 100 };
const margins = { top: 0, bottom: 0, left: 0, right: 0 };
const list = (count, height, attributes = {}, tag = "ul") => {
  const result = new Box(tag, 0, attributes);
  for (let i = 0; i < count; i++)
    result.appendChild(new Box("li", height, { id: String(i) }));
  return result;
};
const paginate = (elements, enabled) => {
  const root = new Box("div");
  elements.forEach((element) => root.appendChild(element));
  breakPage(root, size, margins, enabled);
  return root.children;
};
const lists = (pages) =>
  pages.flatMap((page) => page.children.filter((child) => child.matches("ul,ol")));

test("lists stay together by default", () => {
  const pages = paginate([new Box("p", 40), list(3, 30)]);
  assert.equal(pages.length, 2);
  assert.equal(lists(pages).length, 1);
  assert.equal(lists(pages)[0].children.length, 3);
});

test("enabled splitting uses remaining space and preserves every item", () => {
  const pages = paginate([new Box("p", 40), list(3, 30), new Box("p", 10)], true);
  assert.equal(pages.length, 2);
  assert.deepEqual(
    lists(pages).map((part) => part.children.length),
    [2, 1]
  );
  assert.deepEqual(
    lists(pages).flatMap((part) => part.children.map((item) => item.getAttribute("id"))),
    ["0", "1", "2"]
  );
  assert(
    pages.every(
      (page) =>
        page.children.reduce((height, child) => height + child.clientHeight, 0) <=
        size.height
    )
  );
});

test("ordered lists retain starts, marker type and explicit item values", () => {
  const original = list(5, 40, { start: "7", type: "A", class: "custom-list" }, "ol");
  original.children[2].setAttribute("value", "20");
  const parts = lists(paginate([new Box("p", 20), original], true));
  assert.deepEqual(
    parts.map((part) => part.getAttribute("start")),
    ["7", "20", "22"]
  );
  assert(
    parts.every(
      (part) =>
        part.getAttribute("type") === "A" && part.getAttribute("class") === "custom-list"
    )
  );
  assert.equal(parts[1].children[0].getAttribute("value"), "20");
});

test("reversed ordered lists retain numbering across pages", () => {
  const parts = lists(paginate([list(4, 40, { reversed: "" }, "ol")], true));
  assert.deepEqual(
    parts.map((part) => part.getAttribute("start")),
    ["4", "2"]
  );
  assert(parts.every((part) => part.hasAttribute("reversed")));
});

test("an oversized first item does not create an empty leading page", () => {
  const pages = paginate([list(1, 160)], true);
  assert.equal(pages.length, 1);
  assert.equal(lists(pages)[0].children.length, 1);
});

test("empty lists and explicit page breaks are preserved", () => {
  const pages = paginate(
    [list(0, 0), new Box("div", 0, { class: "md-it-newpage extra" }), new Box("p", 20)],
    true
  );
  assert.equal(pages.length, 2);
  assert.equal(lists(pages).length, 1);
  assert.equal(pages[1].children[0].getAttribute("class"), "md-it-newpage extra");
});
