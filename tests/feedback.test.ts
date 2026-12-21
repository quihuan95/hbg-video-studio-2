import assert from "node:assert/strict";
import { test } from "node:test";
import { feedbackEndpoint, sendFeedback } from "../electron/feedback";
import { redactFeedback } from "../shared/feedback";

test("error previews remove common secrets, URLs and local paths", () => {
  const raw = 'API key: sk_exampleabcdefghijkl\nAuthorization: Bearer original-token\nC:\\Users\\Admin\\project\nhttps://example.test/?token=secret';
  const filtered = redactFeedback(raw);
  assert.doesNotMatch(filtered, /sk_example|Admin|example\.test|original-token/);
});

test("feedback intake endpoints require HTTPS outside loopback", () => {
  assert.equal(feedbackEndpoint("https://support.example.test/hbg")?.href, "https://support.example.test/hbg/reports");
  assert.equal(feedbackEndpoint("http://127.0.0.1:8787")?.port, "8787");
  assert.equal(feedbackEndpoint("http://support.example.test"), undefined);
  assert.equal(feedbackEndpoint("https://support.example.test/?key=123"), undefined);
});

test("feedback fails before attempting to send without a report access code", async () => {
  await assert.rejects(sendFeedback({ id: "9c746865-a04f-4629-9598-13f907d3353b", kind: "feature", title: "Test title",
    description: "Test description of a feature", diagnostics: "", step: "Setup", accessCode: "" },
  new URL("http://127.0.0.1:8787/reports"), "", "0.1.14"), /mã gửi báo cáo/);
});
