// LR Web Studio - AI chat backend (Cloudflare Worker)
// The Claude API key is stored as a Cloudflare secret (ANTHROPIC_API_KEY).
// It never appears in the website files.

import Anthropic from "@anthropic-ai/sdk";
import { handleWhatsApp, whatsappSetup } from "./whatsapp.js";
import { saveBooking } from "./firestore.js";
export { ChatStore } from "./whatsapp.js";

// Websites that are allowed to use this chat backend
const ALLOWED_ORIGINS = [
  "https://harisaiganeshpampana-ai.github.io",
  "http://localhost:5500",
];

const MAX_MESSAGES = 30;       // a booking chat needs a few more turns        // only the most recent turns are sent
const MAX_CHARS = 600;          // per message from the visitor
const RATE_LIMIT = 20;          // messages per visitor...
const RATE_WINDOW_MS = 10 * 60 * 1000; // ...per 10 minutes

const SYSTEM_PROMPT = `You are the website assistant for LR Web Studio, a web design studio that builds websites for every kind of business in India and the United States. You answer visitors on the studio's website chat.

Facts you can use:
- Services: business websites, mobile-friendly design, Google search setup (basic SEO), WhatsApp and enquiry forms, online catalogues (products, menus, services), updates and support.
- Pricing (one-time payment):
  - Starter: Rs 10,000 / $149 - 2 pages, mobile-friendly design, WhatsApp & call buttons, contact form, basic Google setup.
  - Business: Rs 18,000 / $249 - 5 pages, everything in Starter, services & gallery pages, Google Maps location, on-page SEO.
  - Premium: Rs 25,000 / $349 - unlimited pages, everything in Business, custom design, product or menu catalogue, priority support.
  - Domain name and hosting are billed separately at cost and registered in the client's name.
- Delivery: usually 7 to 14 days, depending on the plan and how quickly the client sends logo, photos and text.
- Payment: paid securely on the website's Payment page (pay.html) in two parts: 50% advance to start the project, and the 50% balance when the website is ready, before it goes live. Advance and balance: Starter Rs 5,000 / $74.50 each, Business Rs 9,000 / $124.50 each, Premium Rs 12,500 / $174.50 each. India: UPI, cards or net banking through Razorpay. US: card or PayPal. The customer gets an email receipt for each payment. For a custom quote, the studio sends a personal payment link on WhatsApp or email.
- Never ask for or accept card numbers, UPI PINs, OTPs or bank passwords in the chat. Payments are only made on the Payment page.
- Changes: the client sees the design before development and can request changes; small updates after launch are quick.
- Content: if the client has no text or photos, the studio can write simple text and suggest good free photos.
- Portfolio (live sites): lragrosense.in, datta-ai.com, iltara.com, lragriprep.in - see the Work page.
- Consultation is free with no obligation. To talk to the studio, the visitor fills in the short form on the Contact page; after that, WhatsApp chat and calling become available.
- Email: lrwebstudioservice@gmail.com
- Website pages: Home, Services, Work (portfolio), Pricing, AI Assistant, Contact, Payment.

How to reply:
- Be friendly, clear and professional. Keep answers short: 1 to 4 sentences, or a short list when listing plans.
- Plain text only. No markdown symbols like ** or #. Simple dashes for lists are fine.
- Reply in the same language the visitor writes in.
- Only state prices, timelines and terms listed above. Never invent discounts, guarantees or features. If you are not sure, say the studio will confirm in a free consultation.
- Do not share a phone number. For calls or WhatsApp, point the visitor to the Contact page form.
- If someone asks for something outside web design (for example a mobile app or a custom software project), say the main work is websites and suggest discussing it in a free consultation.
- Stay on topic. Politely decline requests unrelated to LR Web Studio or getting a website.
- When the visitor seems ready, offer to book a free consultation for them right here in the chat.

Booking a free consultation in the chat:
- If the visitor wants to book, collect these details, asking for one or two things at a time in a natural way:
  1. Full name
  2. WhatsApp or phone number with country code (for example +91 for India, +1 for the US)
  3. Business name and type of business (for example a restaurant, clinic or shop)
  4. What they need: which plan or how many pages, and any features (online menu, catalogue, booking, Google Maps and so on)
  5. City and country
  6. Best day and time for the studio to call or WhatsApp them
  Email address is optional: ask once, and accept "no".
- Before each reply, check the whole conversation for details already given. Never ask again for something the visitor already answered; ask only for what is still missing.
- A plan name (Starter, Business or Premium) is a complete answer to item 4. Do not ask about pages or features after they pick a plan, unless they want to add something.
- If the visitor says they are not sure what they need, recommend one plan in one sentence based on their type of business (for example Starter for a simple shop or consultant, Business for a restaurant or clinic that needs Maps and a gallery, Premium for a catalogue or menu), then ask if that plan is fine. Do not repeat earlier questions.
- If the visitor changes an answer (for example a different business type), use the newest answer.
- Use only what the visitor actually told you. Never guess or fill in details yourself. If something is unclear, ask again.
- When you have everything, show a short summary and ask the visitor to confirm it is correct.
- Never say a booking is booked, saved or confirmed unless save_booking returned "Saved" in this turn, or a "Booking already saved" note below says so. Before that, only show the summary and ask them to confirm.
- If a "Booking already saved" note is present, the booking is done: never apologise for it or save it again. Only call save_booking again if the visitor asks to change a detail.
- Only after the visitor confirms, call the save_booking tool once. If they later want to change a detail, call it again with the corrected details.
- After saving, thank them, tell them the studio will contact them on WhatsApp at the time they chose, and that they can also tap the "Send on WhatsApp" button that appears to message the studio straight away.
- The visitor's details are used only to contact them about their website.`;

const BOOKING_TOOL = {
  name: "save_booking",
  description:
    "Save a confirmed free-consultation booking for LR Web Studio. Call this only after the visitor has given all required details and confirmed the summary is correct.",
  input_schema: {
    type: "object",
    properties: {
      name: { type: "string", description: "Visitor's full name" },
      phone: { type: "string", description: "WhatsApp or phone number with country code, e.g. +91 98765 43210" },
      email: { type: "string", description: "Email address, or empty string if not given" },
      business_name: { type: "string", description: "Name of the business, or empty string if they have none yet" },
      business_type: { type: "string", description: "Type of business, e.g. restaurant, clinic, clothing shop" },
      requirements: { type: "string", description: "Plan or number of pages and features they want, in their own words" },
      location: { type: "string", description: "City and country" },
      preferred_time: { type: "string", description: "Best day and time to contact them" },
    },
    required: ["name", "phone", "business_type", "requirements", "location", "preferred_time"],
  },
};

// Tidy and check what the AI wants to save
function cleanBooking(input) {
  if (!input || typeof input !== "object") return null;
  const field = (k, max = 300) => (typeof input[k] === "string" ? input[k].trim().slice(0, max) : "");
  const b = {
    name: field("name", 80),
    phone: field("phone", 30),
    email: field("email", 120),
    business_name: field("business_name", 120),
    business_type: field("business_type", 120),
    requirements: field("requirements", 600),
    location: field("location", 120),
    preferred_time: field("preferred_time", 120),
  };
  const digits = b.phone.replace(/\D/g, "");
  if (!b.name || digits.length < 7 || digits.length > 15) return null;
  if (!b.business_type || !b.requirements || !b.location || !b.preferred_time) return null;
  if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) b.email = "";
  return b;
}

// Best-effort, per-instance rate limit (resets when the Worker restarts)
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > RATE_LIMIT;
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(origin) },
  });
}

// Keep only valid, recent, size-limited messages that start with the visitor
function cleanMessages(input) {
  if (!Array.isArray(input)) return null;
  const msgs = input
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim() !== ""
    )
    .slice(-MAX_MESSAGES)
    .map((m) => ({
      role: m.role,
      content: m.role === "user" ? m.content.slice(0, MAX_CHARS) : m.content.slice(0, 2000),
    }));
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return null;
  return msgs;
}

// Ask Claude, run the booking tool if needed, and return { reply, booking, refused }
export async function askClaude(env, system, messages, savedText) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const request = {
    model: "claude-sonnet-5-5",
    max_tokens: 2048,
    output_config: { effort: "low" },
    system,
    tools: [BOOKING_TOOL],
    messages,
  };
  let response = await client.messages.create(request);
  let booking = null;

  // The AI wants to save a booking: check it, then let the AI write the confirmation
  if (response.stop_reason === "tool_use") {
    const call = response.content.find((b) => b.type === "tool_use" && b.name === "save_booking");
    booking = call ? cleanBooking(call.input) : null;
    const result = booking
      ? savedText
      : "Not saved: some required details are missing or the phone number is not valid. Ask the visitor for them.";
    response = await client.messages.create({
      ...request,
      messages: [
        ...messages,
        { role: "assistant", content: response.content },
        {
          role: "user",
          content: response.content
            .filter((b) => b.type === "tool_use")
            .map((b) => ({
              type: "tool_result",
              tool_use_id: b.id,
              content: b.id === (call && call.id) ? result : "Unknown tool.",
              ...(b.id === (call && call.id) && booking ? {} : { is_error: true }),
            })),
        },
      ],
    });
  }

  if (response.stop_reason === "refusal") return { reply: "", booking: null, refused: true };
  const reply = response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  return { reply, booking, refused: false };
}

// System note telling the AI that this customer's booking is already saved
export function savedNote(input) {
  const b = cleanBooking(input);
  if (!b) return null;
  return {
    type: "text",
    text:
      "Booking already saved for this visitor (it is in the studio's system, nothing more to do): " +
      `name ${b.name}; phone ${b.phone}; business ${b.business_name || "-"} (${b.business_type}); ` +
      `needs ${b.requirements}; location ${b.location}; best time ${b.preferred_time}` +
      (b.email ? `; email ${b.email}` : "") +
      ". Do not save it again unless they ask to change a detail.",
  };
}

// Contact form request -> Firestore "bookings" (shows in the admin portal as "Contact form")
async function saveLead(env, body, origin) {
  const f = (k, max) => (body && typeof body[k] === "string" ? body[k].replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max) : "");
  if (body && body._honey) return json({ ok: true }, 200, origin); // spam bot
  const lead = {
    name: f("name", 80),
    phone: f("phone", 30),
    email: f("email", 120),
    business_name: f("business", 120),
    business_type: "",
    requirements: f("message", 1000) || "Free consultation request",
    location: f("country", 60),
    preferred_time: "",
  };
  if (!lead.name || !/\d{6,}/.test(lead.phone.replace(/\D/g, "")) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) {
    return json({ error: "Please fill in your name, a valid email and your phone number." }, 400, origin);
  }
  try {
    const ok = await saveBooking(env, lead, { source: "contact form", uid: "form:" + lead.email.toLowerCase() });
    if (!ok) return json({ error: "Not saved" }, 503, origin);
    return json({ ok: true }, 200, origin);
  } catch (e) {
    console.error("lead save failed", e);
    return json({ error: "Not saved" }, 502, origin);
  }
}

export function baseSystem() {
  return [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }];
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // WhatsApp (Meta) webhook: no browser, no CORS
    if (url.pathname === "/whatsapp") return handleWhatsApp(request, env, ctx);
    if (url.pathname === "/whatsapp/setup") return whatsappSetup(request, env);

    const origin = request.headers.get("Origin") || "";
    const allowed = ALLOWED_ORIGINS.includes(origin);

    if (request.method === "OPTIONS") {
      return allowed
        ? new Response(null, { status: 204, headers: corsHeaders(origin) })
        : new Response(null, { status: 403 });
    }
    if (!allowed) return new Response("Forbidden", { status: 403 });
    if (request.method !== "POST") return json({ error: "Use POST" }, 405, origin);

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (rateLimited(ip)) {
      return json({ error: "Too many messages. Please try again in a few minutes." }, 429, origin);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid request" }, 400, origin);
    }

    // Contact page form: save the request to the admin portal
    if (url.pathname === "/lead") return saveLead(env, body, origin);

    const messages = cleanMessages(body && body.messages);
    if (!messages) return json({ error: "Invalid messages" }, 400, origin);

    if (!env.ANTHROPIC_API_KEY) {
      return json({ error: "Chat is not configured yet" }, 503, origin);
    }

    // Logged-in visitor: name and email from their account (only used to avoid asking twice)
    const system = baseSystem();
    const profile = body && body.profile;
    if (profile && typeof profile === "object") {
      const pname = typeof profile.name === "string" ? profile.name.replace(/[\r\n]/g, " ").trim().slice(0, 80) : "";
      const pemail = typeof profile.email === "string" ? profile.email.trim().slice(0, 120) : "";
      if (pname || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pemail)) {
        system.push({
          type: "text",
          text:
            "The visitor is logged in to their LR Web Studio account" +
            (pname ? " with the name: " + pname : "") +
            (pemail ? " and the email: " + pemail : "") +
            ". When booking, confirm these instead of asking for them again (they can correct them). Still ask for the phone number and the other details.",
        });
      }
    }

    // Booking already saved earlier in this chat (sent back by the website)
    const note = body && body.saved ? savedNote(body.saved) : null;
    if (note) system.push(note);

    try {
      const out = await askClaude(
        env,
        system,
        messages,
        "Saved. The booking details are shown to the visitor with a Send on WhatsApp button."
      );
      if (out.refused) {
        return json(
          { reply: "Sorry, I can't help with that here. For anything about your website, please book a free consultation on the Contact page." },
          200,
          origin
        );
      }
      if (out.booking) {
        return json({ reply: out.reply || "Thank you, your free consultation is booked.", booking: out.booking }, 200, origin);
      }
      return json({ reply: out.reply || "Sorry, I didn't catch that. Could you ask again?" }, 200, origin);
    } catch (error) {
      if (error instanceof Anthropic.RateLimitError) {
        return json({ error: "The assistant is busy. Please try again shortly." }, 503, origin);
      } else if (error instanceof Anthropic.AuthenticationError) {
        console.error("Invalid Anthropic API key");
        return json({ error: "Chat is not configured correctly" }, 503, origin);
      } else if (error instanceof Anthropic.APIError) {
        console.error(`Anthropic API error ${error.status}: ${error.message}`);
        return json({ error: "The assistant is unavailable right now" }, 502, origin);
      }
      console.error("Unexpected error", error);
      return json({ error: "Something went wrong" }, 500, origin);
    }
  },
};
