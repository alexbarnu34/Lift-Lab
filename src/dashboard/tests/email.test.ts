import { test } from "node:test";
import assert from "node:assert/strict";
import { createInviteMailer } from "../lib/email";

const invite = {
  to: "creator@example.com",
  inviteUrl: "http://localhost:3000/invite/abc",
  campaignTitle: "Winter push",
  songTitle: "Song",
  artist: "Artist",
  labelName: "Label",
};

test("without Gmail settings no email is sent and the missing setting is named in the log", async () => {
  const saved = { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD, warn: console.warn };
  const warnings: string[] = [];
  process.env.GMAIL_USER = "label@gmail.com";
  delete process.env.GMAIL_APP_PASSWORD;
  console.warn = (message: string) => warnings.push(message);
  try {
    const sent = await createInviteMailer().send([invite]);
    assert.equal(sent.size, 0);
    assert.match(warnings.join("\n"), /GMAIL_APP_PASSWORD not set/);
    assert.doesNotMatch(warnings.join("\n"), /GMAIL_USER/);
  } finally {
    console.warn = saved.warn;
    if (saved.user === undefined) delete process.env.GMAIL_USER; else process.env.GMAIL_USER = saved.user;
    if (saved.pass !== undefined) process.env.GMAIL_APP_PASSWORD = saved.pass;
  }
});
