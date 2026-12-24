import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Docker image includes every local server module", () => {
  const root = new URL("../", import.meta.url);
  const docker = readFileSync(new URL("Dockerfile", root), "utf8");
  const copied = new Set([...docker.matchAll(/^COPY (.+) \.\/$/gm)].flatMap(match => match[1].split(" ")));
  const visited = new Set();
  function check(name) {
    if (visited.has(name)) return;
    visited.add(name);
    assert.ok(copied.has(name), `Dockerfile must copy ${name}`);
    const source = readFileSync(new URL(name, root), "utf8");
    for (const match of source.matchAll(/from ["']\.\/([^"']+\.js)["']/g)) check(match[1]);
  }
  check("server.js");
});
