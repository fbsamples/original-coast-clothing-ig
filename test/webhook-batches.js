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

async function main() {
  const handled = [];
  const replies = [];
  const pending = [];
  const noop = () => {};
  let webhook;
  const app = {
    use: noop,
    all: noop,
    get: noop,
    listen: noop,
    post(route, handler) {
      assert.strictEqual(route, "/webhook");
      webhook = handler;
    }
  };
  const modules = {
    express: Object.assign(() => app, { static: noop }),
    "body-parser": { urlencoded: noop, json: noop },
    crypto: {},
    path,
    "./services/receive": class Receive {
      constructor(user, event) {
        this.event = event;
      }
      handlePrivateReply(type, id) {
        replies.push({ type, id });
      }
      handleMessage() {
        handled.push(this.event.message.text);
      }
    },
    "./services/graph-api": {
      getUserProfile: async () => ({ name: "Sample User" }),
      setIcebreakers: noop,
      setPersistentMenu: noop,
      setPageSubscriptions: noop
    },
    "./services/user": require("../services/user"),
    "./services/config": { checkEnvVariables: noop },
    "./i18n.config": { __: key => key }
  };
  const filename = path.join(__dirname, "../app.js");
  const script = new vm.Script(fs.readFileSync(filename, "utf8"), { filename });
  await script.runInNewContext({
    __dirname: path.dirname(filename),
    console: { log: noop, dir: noop, warn: noop },
    require(name) {
      assert.ok(Object.prototype.hasOwnProperty.call(modules, name), name);
      return modules[name];
    }
  });

  const entry = {
    changes: [
      { field: "comments", value: { id: "comment-one" } },
      { field: "another_field", value: { id: "ignored-change" } },
      { field: "comments", value: { id: "comment-two" } }
    ],
    messaging: {
      forEach(callback) {
        pending.push(
          callback({ sender: { id: "sender" }, message: { text: "Hello" } })
        );
      }
    }
  };
  let acknowledged = false;
  webhook(
    { body: { object: "instagram", entry: [entry] } },
    {
      status(code) {
        assert.strictEqual(code, 200);
        return this;
      },
      send(body) {
        assert.strictEqual(body, "EVENT_RECEIVED");
        acknowledged = true;
      }
    }
  );
  assert.strictEqual(acknowledged, true);
  await Promise.all(pending);
  assert.deepStrictEqual(replies, [
    { type: "comment_id", id: "comment-one" },
    { type: "comment_id", id: "comment-two" }
  ]);
  assert.deepStrictEqual(handled, ["Hello"]);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
