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
const User = require("../services/user");

const filename = path.join(__dirname, "../app.js");
const script = new vm.Script(fs.readFileSync(filename, "utf8"), { filename });

async function createSample(getUserProfile) {
  const delivered = [];
  const warnings = [];
  let webhook;
  const app = {
    use() {},
    all() {},
    get() {},
    post(route, handler) {
      assert.strictEqual(route, "/webhook");
      webhook = handler;
    },
    listen() {}
  };
  const noop = () => {};
  const modules = {
    express: Object.assign(() => app, { static: noop }),
    "body-parser": { urlencoded: noop, json: noop },
    crypto: {},
    path,
    "./services/receive": class Receive {
      constructor(user, event) {
        this.user = user;
        this.event = event;
      }
      handleMessage() {
        delivered.push({
          recipient: this.user.igsid,
          name: this.user.name,
          text: this.event.message.text
        });
      }
    },
    "./services/graph-api": {
      getUserProfile,
      setIcebreakers: noop,
      setPersistentMenu: noop,
      setPageSubscriptions: noop
    },
    "./services/user": User,
    "./services/config": { checkEnvVariables: noop },
    "./i18n.config": { __: key => key }
  };
  await script.runInNewContext({
    __dirname: path.dirname(filename),
    console: { log: noop, dir: noop, warn: message => warnings.push(message) },
    require(name) {
      assert.ok(Object.prototype.hasOwnProperty.call(modules, name), name);
      return modules[name];
    }
  });
  assert.strictEqual(typeof webhook, "function");
  return {
    delivered,
    warnings,
    async send(text) {
      const handlers = [];
      const event = { sender: { id: "test-sender" }, message: { text } };
      let status;
      let response;
      webhook(
        {
          body: {
            object: "instagram",
            entry: [
              {
                messaging: {
                  forEach: callback => handlers.push(callback(event))
                }
              }
            ]
          }
        },
        {
          status(code) {
            status = code;
            return this;
          },
          send(body) {
            response = body;
          }
        }
      );
      assert.strictEqual(status, 200);
      assert.strictEqual(response, "EVENT_RECEIVED");
      assert.strictEqual(handlers.length, 1);
      await Promise.all(handlers);
    }
  };
}

async function checkLookupFailure(failure, expectedWarnings) {
  let lookups = 0;
  const sample = await createSample(async () => {
    lookups++;
    return lookups === 1 ? failure() : { name: "Sample User" };
  });
  await sample.send("first message");
  await sample.send("second message");
  await sample.send("third message");
  assert.deepStrictEqual(sample.delivered, [
    { recipient: "test-sender", name: "", text: "first message" },
    { recipient: "test-sender", name: "Sample User", text: "second message" },
    { recipient: "test-sender", name: "Sample User", text: "third message" }
  ]);
  assert.strictEqual(lookups, 2);
  assert.deepStrictEqual(sample.warnings, expectedWarnings);
}

async function main() {
  await checkLookupFailure(() => null, []);
  await checkLookupFailure(() => {
    throw new Error("mock private provider error");
  }, ["Could not load an optional Instagram user profile."]);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
