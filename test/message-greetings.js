/**
 * Copyright 2026-present, Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the BSD-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const filename = path.join(__dirname, "../services/receive.js");
const moduleFixture = { exports: {} };
const modules = {
  "./curation": {},
  "./order": { handlePayload: payload => payload },
  "./response": {
    genNuxMessage: () => "welcome",
    genText: text => text,
    genQuickReply: text => text
  },
  "./care": class Care {
    handlePayload(payload) {
      return payload;
    }
  },
  "./survey": { handlePayload: payload => payload },
  "./graph-api": {},
  "../i18n.config": { __: key => (key === "care.help" ? "Help" : key) }
};
vm.runInNewContext(
  fs.readFileSync(filename, "utf8"),
  {
    module: moduleFixture,
    console: { log() {} },
    require(name) {
      assert.ok(Object.prototype.hasOwnProperty.call(modules, name), name);
      return modules[name];
    }
  },
  { filename }
);
const Receive = moduleFixture.exports;
function handle(text) {
  return new Receive(
    { igsid: "test-sender", name: "Sample" },
    {
      message: { text }
    }
  ).handleTextMessage();
}

assert.strictEqual(handle("Shipping help"), "CARE_HELP");
assert.strictEqual(handle("This is a message")[0], "fallback.any");
assert.strictEqual(handle("éhié")[0], "fallback.any");
assert.strictEqual(handle("  HI!  "), "welcome");
assert.strictEqual(handle("Hi, there"), "welcome");
assert.strictEqual(handle("Let’s start over"), "welcome");
assert.strictEqual(handle("123"), "ORDER_NUMBER");
assert.strictEqual(handle("#feedback"), "CSAT_SUGGESTION");
