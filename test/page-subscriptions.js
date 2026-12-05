/**
 * Copyright 2021-present, Facebook, Inc. All rights reserved.
 *
 * This source code is licensed under the BSD-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const urlModule = require("url");

const graphApiPath = path.join(__dirname, "../services/graph-api.js");
const script = new vm.Script(fs.readFileSync(graphApiPath, "utf8"), {
  filename: graphApiPath
});

async function checkSubscription(response, expectedLog) {
  const logs = [];
  const module = { exports: {} };
  let requestCount = 0;
  const modules = {
    "./config": {
      apiUrl: "https://example.invalid/v11.0",
      pageId: "123",
      pageAccesToken: "test-token"
    },
    "node-fetch": async (url, options) => {
      requestCount++;
      assert.strictEqual(url.pathname, "/v11.0/123/subscribed_apps");
      assert.strictEqual(url.searchParams.get("subscribed_fields"), "feed");
      assert.strictEqual(options.method, "POST");
      return response;
    },
    url: urlModule
  };
  script.runInNewContext({
    module,
    console: {
      log: message => logs.push(["log", message]),
      warn: (...args) => logs.push(["warn", args.join(" ")])
    },
    require(name) {
      assert.ok(Object.prototype.hasOwnProperty.call(modules, name), name);
      return modules[name];
    }
  });

  await module.exports.setPageSubscriptions();
  assert.strictEqual(requestCount, 1);
  assert.deepStrictEqual(logs, [expectedLog]);
}

async function main() {
  const unconfirmed = ["warn", "Page subscriptions were not confirmed."];
  await checkSubscription({ ok: true, json: async () => ({ success: true }) }, [
    "log",
    "Page subscriptions have been set."
  ]);
  await checkSubscription(
    { ok: true, json: async () => ({ success: false }) },
    unconfirmed
  );
  await checkSubscription({ ok: true, json: async () => null }, unconfirmed);
  await checkSubscription(
    { ok: true, json: async () => JSON.parse("not JSON") },
    unconfirmed
  );
  await checkSubscription({ ok: false, statusText: "Bad Request" }, [
    "warn",
    "Error setting page subscriptions Bad Request"
  ]);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
