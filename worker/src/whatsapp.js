// LR Web Studio - WhatsApp auto-replies with Claude (Meta WhatsApp Cloud API)
//
// Secrets (added with "npx wrangler secret put NAME", never stored in files):
//   WA_TOKEN         - Meta access token that can send messages
//   WA_PHONE_ID      - "Phone number ID" from Meta's WhatsApp > API Setup page
//   WA_APP_SECRET    - Meta app secret (to check that messages really come from Meta)
//   WA_VERIFY_TOKEN  - any long random text, also typed into Meta's webhook settings
//   FIREBASE_SA      - Firebase service account JSON (to save bookings for the admin portal)
// Storage: Durable Object "ChatStore" (binding CHATS) keeps recent messages per customer.

import Anthropic from "@anthropic-ai/sdk";
import { DurableObject } from "cloudflare:workers";
import { askClaude, baseSystem, savedNote } from "./index.js";
import { saveBooking } from "./firestore.js";

const HISTORY_TURNS = 24; // messages kept per customer
const HISTORY_TTL = 60 * 60 * 24 * 7; // forget a conversation after 7 days of silence
const MAX_TEXT = 1000;

const WHATSAPP_RULES = `This conversation is happening on WhatsApp, not on the website.
- The customer's WhatsApp number is already known: {PHONE}. When booking, confirm this number instead of asking for it (they can give a different one).
- You are allowed to continue the chat here on WhatsApp; do not send them to the Contact page form to "unlock" WhatsApp.
- Keep replies short and friendly, like a WhatsApp message. Plain text only, no markdown. Use simple dashes for lists.
- For payments, share this link: https://harisaiganeshpampana-ai.github.io/pay.html
- For the portfolio, share: https://harisaiganeshpampana-ai.github.io/work.html
- If the customer asks to talk to a person, say the studio team will reply here personally as soon as possible.
- If earlier in this chat the customer sent a "New consultation booking (from LR Web Studio website)" message, that booking is already saved. Do not book it again; only call save_booking if they ask to change a detail.`;

// Secrets can pick up stray spaces or line breaks when pasted: clean them
function sec(env, name) {
  return String(env[name] || "").trim();
}

function ok(text = "OK") {
  return new Response(text, { status: 200 });
}

// Check Meta's signature so nobody else can post fake messages
async function validSignature(request, raw, secret) {
  const header = request.headers.get("X-Hub-Signature-256") || "";
  if (!secret || !header.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

async function graph(env, path, body) {
  const version = env.GRAPH_VERSION || "v23.0";
  const res = await fetch(`https://graph.facebook.com/${version}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sec(env, "WA_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error("WhatsApp API error", res.status, await res.text());
  return res.ok;
}

function sendText(env, to, text) {
  return graph(env, `${sec(env, "WA_PHONE_ID")}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "text",
    text: { body: text.slice(0, 4000), preview_url: true },
  });
}

function markRead(env, messageId) {
  return graph(env, `${sec(env, "WA_PHONE_ID")}/messages`, {
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
  });
}

// One-time setup for a new phone number, run by the owner:
//   POST /whatsapp/setup  with header "X-Setup-Key: <WA_VERIFY_TOKEN>" and JSON {"pin":"123456","waba":"<Messaging/WhatsApp account ID>"}
// Registers the number for Cloud API and subscribes this app to the account's webhooks.
export async function whatsappSetup(request, env) {
  const key = sec(env, "WA_VERIFY_TOKEN");
  if (request.method !== "POST" || !key || request.headers.get("X-Setup-Key") !== key) {
    return new Response("Forbidden", { status: 403 });
  }
  let body = {};
  try {
    body = await request.json();
  } catch {}
  // Clear one customer's chat memory: {"reset":"919876543210"}
  if (body.reset && env.CHATS) {
    const num = String(body.reset).replace(/\D/g, "");
    await env.CHATS.get(env.CHATS.idFromName(num)).reset();
    return Response.json({ reset: num });
  }
  const pin = String(body.pin || "");
  const waba = String(body.waba || "").replace(/\D/g, "");
  if (!/^\d{6}$/.test(pin) || !waba) return new Response("Need a 6-digit pin and waba id", { status: 400 });

  const version = env.GRAPH_VERSION || "v23.0";
  const call = async (path, payload) => {
    const res = await fetch(`https://graph.facebook.com/${version}/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sec(env, "WA_TOKEN")}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  const register = await call(`${sec(env, "WA_PHONE_ID")}/register`, { messaging_product: "whatsapp", pin });
  const subscribe = await call(`${waba}/subscribed_apps`, {});
  return new Response(JSON.stringify({ register, subscribe }, null, 2), {
    headers: { "Content-Type": "application/json" },
  });
}

export async function handleWhatsApp(request, env, ctx) {
  const url = new URL(request.url);

  // 1. Meta checks the webhook once when you connect it
  if (request.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge") || "";
    if (mode === "subscribe" && sec(env, "WA_VERIFY_TOKEN") && token === sec(env, "WA_VERIFY_TOKEN")) return ok(challenge);
    return new Response("Forbidden", { status: 403 });
  }
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  // 2. A new message (or a delivery update) from Meta
  const raw = await request.text();
  if (!(await validSignature(request, raw, sec(env, "WA_APP_SECRET")))) return new Response("Bad signature", { status: 401 });

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return ok();
  }

  const incoming = [];
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      const names = Object.fromEntries((value.contacts || []).map((c) => [c.wa_id, c.profile && c.profile.name]));
      for (const m of value.messages || []) incoming.push({ m, name: names[m.from] || "" });
    }
  }

  // Answer after replying 200 to Meta, so Meta does not retry
  if (incoming.length && env.CHATS) {
    ctx.waitUntil(
      Promise.all(
        incoming.map((x) =>
          env.CHATS.get(env.CHATS.idFromName(String(x.m.from))).handle(x.m, x.name).catch((e) => console.error("ChatStore error", e))
        )
      )
    );
  }
  return ok();
}

// One Durable Object per customer: always-current chat memory, and messages from
// the same customer are answered strictly one after another (no mixed-up replies).
export class ChatStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.queue = Promise.resolve();
  }

  handle(m, profileName) {
    const run = this.queue.then(() => replyTo(this.env, this.ctx.storage, m, profileName));
    this.queue = run.catch(() => {});
    return run;
  }

  // Clear this customer's chat memory (used from the setup step)
  async reset() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    return true;
  }

  // Forget the conversation after 7 days of silence
  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

async function replyTo(env, storage, m, profileName) {
  try {
    // Meta can deliver the same message twice: answer each one only once
    const seen = (await storage.get("seen")) || [];
    if (seen.includes(m.id)) return;
    await storage.put("seen", [...seen, m.id].slice(-50));

    const from = m.from;
    markRead(env, m.id).catch(() => {});

    let text = "";
    if (m.type === "text") text = (m.text && m.text.body) || "";
    else if (m.type === "button") text = (m.button && m.button.text) || "";
    else if (m.type === "interactive") {
      const i = m.interactive || {};
      text = (i.button_reply && i.button_reply.title) || (i.list_reply && i.list_reply.title) || "";
    }
    text = text.trim().slice(0, MAX_TEXT);

    if (!text) {
      await sendText(env, from, "Thanks for your message! I can read text messages only. Please type your question and I'll reply right away.");
      return;
    }

    // Recent conversation with this customer
    let history = (await storage.get("history")) || [];
    history.push({ role: "user", content: text });
    history = history.slice(-HISTORY_TURNS);
    while (history.length && history[0].role !== "user") history.shift();

    // A booking already saved on the website, sent here with the "Send on WhatsApp" button:
    // just confirm it (it is already in the admin portal), do not book it again.
    if (/^new consultation booking \(from lr web studio website\)/i.test(text)) {
      const nameMatch = text.match(/^Name:\s*(.+)$/im);
      const first = nameMatch ? nameMatch[1].trim().split(/\s+/)[0].slice(0, 30) : "";
      const reply =
        `Thank you${first ? ", " + first : ""}! We have received your consultation booking from our website. ` +
        "The LR Web Studio team will contact you here on WhatsApp at the time you chose. " +
        "If you want to change any detail or have a question, just send it here.";
      const field = (k) => ((text.match(new RegExp("^" + k + ":[ \\t]*(.+)$", "im")) || [])[1] || "").trim();
      const biz = field("Business");
      await storage.put("saved", {
        name: field("Name"),
        phone: field("Phone") || "+" + from,
        email: field("Email"),
        business_name: "",
        business_type: biz,
        requirements: field("Needs"),
        location: field("Location"),
        preferred_time: field("Best time to contact"),
      });
      history.push({ role: "assistant", content: reply });
      await storage.put("history", history.slice(-HISTORY_TURNS));
      await storage.setAlarm(Date.now() + HISTORY_TTL * 1000);
      await sendText(env, from, reply);
      return;
    }

    const system = baseSystem();
    const phone = "+" + from;
    system.push({
      type: "text",
      text:
        WHATSAPP_RULES.replace("{PHONE}", phone) +
        (profileName ? `
- Their WhatsApp profile name is "${String(profileName).slice(0, 60)}". Confirm their real name before booking.` : ""),
    });

    // Remember saved bookings as a fact, so the AI never re-saves or apologises
    const saved = await storage.get("saved");
    const note = saved ? savedNote(saved) : null;
    if (note) system.push(note);

    let reply = "";
    try {
      const out = await askClaude(
        env,
        system,
        history,
        "Saved. The studio has the booking and will contact the customer here on WhatsApp at the chosen time."
      );
      if (out.booking) {
        const ok = await saveBooking(env, out.booking, { source: "whatsapp", whatsapp: phone }).catch((e) => {
          console.error("Could not save WhatsApp booking", e);
          return false;
        });
        if (ok) await storage.put("saved", out.booking);
      }
      reply = out.refused
        ? "Sorry, I can't help with that here. Ask me anything about getting a website for your business."
        : out.reply || "Sorry, I didn't catch that. Could you say it again?";
    } catch (e) {
      if (e instanceof Anthropic.APIError) console.error("Claude error", e.status, e.message);
      else console.error("Reply error", e);
      reply = "Thanks for your message! Our assistant is busy right now. The LR Web Studio team will reply to you here shortly.";
    }

    history.push({ role: "assistant", content: reply });
    await storage.put("history", history.slice(-HISTORY_TURNS));
    await storage.setAlarm(Date.now() + HISTORY_TTL * 1000);
    await sendText(env, from, reply);
  } catch (e) {
    console.error("WhatsApp handler error", e);
  }
}
