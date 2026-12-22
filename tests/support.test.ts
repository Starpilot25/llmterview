import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSupport, micHelpKind } from "../lib/client/audio";

const fn = () => {};
const browser = (over: Record<string, unknown> = {}) =>
  ({ isSecureContext: true, navigator: { userAgent: "Firefox/140.0", mediaDevices: { getUserMedia: fn } }, MediaRecorder: fn, AudioContext: fn, AudioWorkletNode: fn, WebSocket: fn, ...over }) as unknown as Window & typeof globalThis;
const reason = (over: Record<string, unknown>) => {
  const r = checkSupport(browser(over));
  assert.equal(r.ok, false);
  return r.ok ? "" : r.reason;
};

test("any browser with the features can start, whatever its name", () => {
  assert.deepEqual(checkSupport(browser()), { ok: true, liveTranscript: true });
  assert.deepEqual(checkSupport(browser({ AudioContext: undefined, webkitAudioContext: fn })), { ok: true, liveTranscript: true });
});

test("missing only live transcript features doesn't block Start", () => {
  assert.deepEqual(checkSupport(browser({ AudioWorkletNode: undefined })), { ok: true, liveTranscript: false });
  assert.deepEqual(checkSupport(browser({ WebSocket: undefined })), { ok: true, liveTranscript: false });
});

test("a missing required feature blocks Start and is named", () => {
  assert.match(reason({ navigator: { userAgent: "Chrome/150.0" } }), /can't use the microphone\./);
  assert.match(reason({ MediaRecorder: undefined }), /can't record audio\./);
  assert.match(reason({ AudioContext: undefined }), /can't play the interviewer's voice\./);
  assert.match(reason({ MediaRecorder: undefined, AudioContext: undefined }), /can't record audio or play the interviewer's voice\./);
  assert.match(reason({ isSecureContext: false, navigator: { userAgent: "" } }), /HTTPS/);
});

test("blocked-microphone steps match the browser", () => {
  const kind = (userAgent: string, maxTouchPoints = 0) => micHelpKind({ userAgent, maxTouchPoints });
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  const chrome = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0";
  assert.equal(kind(mac), "safari-desktop");
  assert.equal(kind(mac, 5), "safari-mobile"); // iPad
  assert.equal(kind(`${iphone} Version/18.0 Mobile/15E148 Safari/604.1`), "safari-mobile");
  assert.equal(kind(`${iphone} CriOS/140.0 Mobile/15E148 Safari/604.1`), "mobile");
  assert.equal(kind(`${iphone} Version/18.0 EdgiOS/140.0 Mobile/15E148 Safari/604.1`), "mobile");
  assert.equal(kind(`Mozilla/5.0 (Linux; Android 10; K) ${chrome} Mobile Safari/537.36`), "mobile");
  assert.equal(kind(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Safari/537.36 Edg/140.0`), "desktop");
  assert.equal(kind("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0"), "desktop");
});
