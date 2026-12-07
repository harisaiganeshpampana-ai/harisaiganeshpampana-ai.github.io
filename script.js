/* =========================================================
   LR Web Studio - YOUR SETTINGS
   Change ONLY the values inside the quotes below.
   ========================================================= */
const SETTINGS = {
  // The email where contact-form messages will arrive
  email: "lrwebstudioservice@gmail.com",

  // WhatsApp and phone number: country code + number, digits only (91 = India)
  whatsapp: "917060075690",
  phone: "+917060075690",

  // Your Instagram username, without the @
  instagram: "lrwebstudioservice",

  // The first message that appears when someone opens WhatsApp chat
  whatsappMessage: "Hi LR Web Studio, I just filled the form on your website. I'd like a free consultation.",

  // true  = visitors must fill the contact form before the floating WhatsApp button opens chat
  // false = the floating WhatsApp button opens chat straight away
  whatsappAfterForm: true,

  // Address of your AI chat backend (Cloudflare Worker).
  // Leave empty "" to use the built-in auto-replies only.
  aiChatUrl: "https://lr-web-studio-chat.lr-web-studio-chat.workers.dev",

  // ONLINE PAYMENTS (Payment page)
  // India: paste each Razorpay Payment Page link between the quotes.
  // US: your PayPal.me name (from paypal.me/YOURNAME), without "paypal.me/".
  // Leave a link empty "" and that button sends the customer to the contact page instead.
  payments: {
    starterAdvance:  "https://rzp.io/rzp/Oc2Nga0",   // Rs 5,000
    starterBalance:  "https://rzp.io/rzp/eRfdyEqi",   // Rs 5,000
    businessAdvance: "https://rzp.io/rzp/AgxJVIYZ",   // Rs 9,000
    businessBalance: "https://rzp.io/rzp/QBAkcKC",   // Rs 9,000
    premiumAdvance:  "https://rzp.io/rzp/nvIfR3zC",   // Rs 12,500
    premiumBalance:  "https://rzp.io/rzp/rj4S2WQ5",   // Rs 12,500
    paypalName:      ""
  },

  // LOGIN (Google + email) with Firebase.
  // Paste the values from Firebase > Project settings > Your apps > Web app.
  // While apiKey is empty, login stays off and the contact form unlocks WhatsApp as before.
  firebase: {
    apiKey: "AIzaSyCmc9XngUXkm4sXCb3wRZBu_28aMAa-7jY",
    authDomain: "lr-web-studio.firebaseapp.com",
    projectId: "lr-web-studio",
    storageBucket: "lr-web-studio.firebasestorage.app",
    messagingSenderId: "833843593008",
    appId: "1:833843593008:web:b5cf82dad8ce82e20a12f5"
  }
};

// Login helpers used below
function lrLoginOn() { return Boolean(SETTINGS.firebase && SETTINGS.firebase.apiKey && SETTINGS.firebase.projectId); }
function lrUser() { return window.lrAuth && window.lrAuth.user; }
function lrCurrentPage() { return (location.pathname.split("/").pop() || "index.html").toLowerCase(); }

/* =========================================================
   You do not need to change anything below this line.
   ========================================================= */


document.addEventListener("DOMContentLoaded", function () {
  function $(id) { return document.getElementById(id); }

  /* ---------- Contact links (on every page that has them) ---------- */
  document.querySelectorAll(".js-whatsapp").forEach(function (a) {
    a.href = "https://wa.me/" + SETTINGS.whatsapp + "?text=" + encodeURIComponent(SETTINGS.whatsappMessage);
  });
  document.querySelectorAll(".js-call").forEach(function (a) { a.href = "tel:" + SETTINGS.phone; });
  document.querySelectorAll(".js-email").forEach(function (a) {
    a.href = "mailto:" + SETTINGS.email;
    const label = a.querySelector("span") || a;
    label.textContent = SETTINGS.email;
  });
  document.querySelectorAll(".js-instagram").forEach(function (a) {
    a.href = "https://instagram.com/" + SETTINGS.instagram;
  });

  /* ---------- Header shadow after scrolling ---------- */
  const header = document.querySelector(".header");
  function onScroll() { header.classList.toggle("is-scrolled", window.scrollY > 8); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- Gentle fade-in for sections below the screen ---------- */
  if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          const el = e.target;
          el.classList.add("is-visible");
          io.unobserve(el);
          // remove the animation classes afterwards so hover effects still work
          setTimeout(function () { el.classList.remove("reveal", "is-visible"); }, 700);
        }
      });
    }, { rootMargin: "0px 0px -40px 0px" });
    document.querySelectorAll(".section__head, .card, .work, .plan, .steps li, .service-row, .why__list li, .faq details, .cta__inner")
      .forEach(function (el) {
        if (el.getBoundingClientRect().top > window.innerHeight) { el.classList.add("reveal"); io.observe(el); }
      });
  }

  /* ---------- Footer year ---------- */
  if ($("year")) $("year").textContent = new Date().getFullYear();

  /* ---------- Mobile menu ---------- */
  const toggle = document.querySelector(".nav-toggle");
  const nav = $("nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      const open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", open);
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    });
  }

  /* ---------- Price switch: India (₹) / US ($) ---------- */
  const regionButtons = document.querySelectorAll(".region__btn");
  function setRegion(region) {
    regionButtons.forEach(function (btn) {
      const active = btn.dataset.region === region;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active);
    });
    document.querySelectorAll(".plan__price").forEach(function (price) {
      price.querySelector(".plan__cur").textContent = region === "usd" ? "$" : "\u20B9";
      price.querySelector(".plan__amount").textContent = price.dataset[region];
    });
    document.querySelectorAll(".js-money").forEach(function (el) { el.textContent = el.dataset[region]; });
  }
  if (regionButtons.length) {
    regionButtons.forEach(function (btn) {
      btn.addEventListener("click", function () { setRegion(btn.dataset.region); });
    });
    // Visitors outside India see US prices first
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      if (tz && tz !== "Asia/Kolkata" && tz !== "Asia/Calcutta") setRegion("usd");
    } catch (e) { /* keep India prices */ }
  }

  /* ---------- Payment page ---------- */
  const payButtons = document.querySelectorAll(".js-pay");
  if (payButtons.length) {
    const pay = SETTINGS.payments || {};
    function updatePay(region) {
      document.querySelectorAll(".js-money").forEach(function (el) { el.textContent = el.dataset[region]; });
      let missing = false;
      payButtons.forEach(function (btn) {
        const key = btn.dataset.pay;
        let url = "";
        if (region === "usd") {
          if (pay.paypalName) url = "https://www.paypal.com/paypalme/" + encodeURIComponent(pay.paypalName) + "/" + btn.dataset.usdAmount + "USD";
        } else {
          url = pay[key] || "";
        }
        if (url) {
          btn.href = url;
          btn.target = "_blank";
          btn.rel = "noopener";
        } else {
          missing = true;
          btn.href = "contact.html?plan=" + encodeURIComponent(key.replace(/(Advance|Balance)$/, "")) + "&pay=" + key;
          btn.removeAttribute("target");
        }
      });
      const note = $("pay-setup");
      if (note) note.hidden = !missing;
    }
    regionButtons.forEach(function (btn) {
      btn.addEventListener("click", function () { updatePay(btn.dataset.region); });
    });
    const active = document.querySelector(".region__btn.is-active");
    updatePay(active ? active.dataset.region : "inr");
  }

  /* ---------- Contact form (contact page only) ---------- */
  const form = $("contact-form");
  if (!form) return;

  const status = $("form-status");
  const submitBtn = $("submit-btn");
  const unlocked = $("unlocked");

  // If they clicked "Get started" on a plan, mention that plan in the message box
  const plan = new URLSearchParams(location.search).get("plan");
  const payFor = new URLSearchParams(location.search).get("pay") || "";
  if (plan && /^[A-Za-z ]{1,20}$/.test(plan)) {
    const name = plan.charAt(0).toUpperCase() + plan.slice(1);
    $("message").value = /Balance$/.test(payFor)
      ? "I'd like to pay the 50% balance for my " + name + " plan website. Please send me a payment link."
      : /Advance$/.test(payFor)
        ? "I'd like to pay the 50% advance for the " + name + " plan. Please send me a payment link."
        : "I'm interested in the " + name + " plan.";
  }

  function showUnlocked() {
    form.hidden = true;
    unlocked.hidden = false;
  }

  // Someone who already filled the form before sees the buttons straight away
  if (!lrLoginOn() && localStorage.getItem("lr_form_sent") === "yes") showUnlocked();

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    status.textContent = "";
    status.classList.remove("is-error");

    // Check required fields
    let firstBad = null;
    ["name", "email", "phone"].forEach(function (id) {
      const input = $(id);
      const ok = input.value.trim() !== "" && input.checkValidity();
      input.classList.toggle("is-invalid", !ok);
      if (!ok && !firstBad) firstBad = input;
    });
    if (firstBad) {
      status.textContent = "Please fill in your name, a valid email and your phone number.";
      status.classList.add("is-error");
      firstBad.focus();
      return;
    }

    const data = Object.fromEntries(new FormData(form));
    if (data._honey) return; // spam bot
    data._subject = "New consultation request - " + data.name;
    data._template = "table";

    submitBtn.disabled = true;
    submitBtn.textContent = "Sending...";

    // 1) Save to the admin portal (through the chat Worker)
    const saveToPortal = SETTINGS.aiChatUrl
      ? fetch(SETTINGS.aiChatUrl.replace(/\/+$/, "") + "/lead", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data)
        }).then(function (res) { return res.ok; }).catch(function () { return false; })
      : Promise.resolve(false);

    // 2) Also email it to the studio (FormSubmit)
    const sendEmail = fetch("https://formsubmit.co/ajax/" + SETTINGS.email, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(data)
    })
      .then(function (res) { return res.json(); })
      .then(function (result) { return String(result.success) === "true" || /activat/i.test(result.message || ""); })
      .catch(function () { return false; });

    // The request counts as sent if either one worked
    Promise.all([saveToPortal, sendEmail])
      .then(function (results) {
        if (!results[0] && !results[1]) throw new Error("Failed");
        localStorage.setItem("lr_form_sent", "yes");
        if (lrLoginOn() && !lrUser()) {
          form.reset();
          status.innerHTML = 'Thank you, your request is in. <a href="login.html?next=contact.html&for=whatsapp">Log in</a> to chat on WhatsApp or call us now.';
        } else {
          showUnlocked();
        }
      })
      .catch(function () {
        status.textContent = "Sorry, the message could not be sent. Please check your internet and try again.";
        status.classList.add("is-error");
      })
      .finally(function () {
        submitBtn.disabled = false;
        submitBtn.textContent = "Request free consultation";
      });
  });
});

/* =========================================================
   Floating buttons: WhatsApp (left) and Chat assistant (right)
   ========================================================= */
document.addEventListener("DOMContentLoaded", function () {
  const formDone = function () { return localStorage.getItem("lr_form_sent") === "yes"; };
  const waUrl = "https://wa.me/" + SETTINGS.whatsapp + "?text=" + encodeURIComponent(SETTINGS.whatsappMessage);

  function openWhatsApp() {
    if (lrLoginOn()) {
      if (!lrUser()) {
        location.href = "login.html?next=" + lrCurrentPage() + "&for=whatsapp";
        return;
      }
      window.open(waUrl, "_blank", "noopener");
    } else if (SETTINGS.whatsappAfterForm && !formDone()) {
      location.href = "contact.html?from=whatsapp";
    } else {
      window.open(waUrl, "_blank", "noopener");
    }
  }

  /* ---------- On the contact page, explain why they landed there ---------- */
  const status = document.getElementById("form-status");
  if (status && new URLSearchParams(location.search).get("from") === "whatsapp" && !formDone()) {
    status.textContent = "Please fill in this short form first. WhatsApp chat opens right after.";
  }

  /* ---------- WhatsApp button ---------- */
  const wa = document.createElement("button");
  wa.className = "fab fab--wa";
  wa.type = "button";
  wa.setAttribute("aria-label", "Chat on WhatsApp");
  wa.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21l1.7-4.9A9 9 0 1 1 8 19.6z"/><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .9a5 5 0 0 1-2.3-2.3l.9-1-1-2z"/></svg>' +
    '<span class="fab__label">WhatsApp</span>';
  wa.addEventListener("click", openWhatsApp);
  document.body.appendChild(wa);

  /* ---------- Chat assistant ---------- */
  const isUS = (function () {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      return tz !== "" && tz !== "Asia/Kolkata" && tz !== "Asia/Calcutta";
    } catch (e) { return false; }
  })();
  const P = isUS
    ? { s: "$149", b: "$249", p: "$349" }
    : { s: "\u20B910,000", b: "\u20B918,000", p: "\u20B925,000" };

  // Answers. Each has words to look for, the reply, and optional buttons.
  const ANSWERS = [
    { keys: ["price", "pricing", "cost", "charge", "rate", "fee", "how much", "budget", "plan", "package", "rs", "rupee", "dollar", "\u20B9", "$"],
      reply: "Here are our one-time prices:\n\u2022 Starter: " + P.s + " (2 pages)\n\u2022 Business: " + P.b + " (5 pages)\n\u2022 Premium: " + P.p + " (unlimited pages, custom design)\nDomain and hosting are billed separately at cost.",
      buttons: [["See full pricing", "pricing.html"], ["Book free consultation", "contact.html"]] },
    { keys: ["how long", "how many days", "time", "long", "days", "take", "deliver", "when", "fast", "quick", "deadline"],
      reply: "Most websites are ready in 7 to 14 days. It depends on the plan and how quickly you can send your logo, photos and text." },
    { keys: ["pay", "payment", "upi", "paypal", "advance", "bank", "transfer", "installment"],
      reply: "You pay securely on our Payment page in two parts: 50% to start and 50% when the website is ready, before it goes live. India: UPI, cards or net banking. US: card or PayPal. You get a receipt by email.",
      buttons: [["Go to payment page", "pay.html"]] },
    { keys: ["domain", "hosting", "host", "server", ".com", ".in"],
      reply: "Domain name and hosting are billed separately at cost. I help you choose and set them up, and they are registered in your name, so you own them." },
    { keys: ["service", "offer", "what do you do", "provide", "build", "make"],
      reply: "I design and build business websites for any type of business: mobile-friendly design, Google search setup, WhatsApp and enquiry forms, online catalogues, and updates and support.",
      buttons: [["View services", "services.html"]] },
    { keys: ["portfolio", "work", "example", "sample", "previous", "project", "demo"],
      reply: "You can see live websites I have built on the Work page.",
      buttons: [["View our work", "work.html"]] },
    { keys: ["shop", "store", "ecommerce", "e-commerce", "product", "catalog", "catalogue", "menu", "sell"],
      reply: "Yes. I can add a product, service or menu catalogue with photos and prices, and customers can order or enquire on WhatsApp. This is included in the Premium plan." },
    { keys: ["seo", "google", "search", "rank", "find"],
      reply: "Every website includes basic Google setup: page titles, descriptions, fast loading and a Google Maps location. The Business plan adds on-page SEO." },
    { keys: ["change", "update", "edit", "modify", "support", "maintenance", "revision"],
      reply: "You see the design before development starts and can request changes. After launch, small updates like new text, photos or prices are quick and simple." },
    { keys: ["mobile app", "android app", "ios app", "app", "application", "play store", "app store"],
      reply: "My main work is websites, and every site works perfectly on phones. For a mobile app or a custom project, let's discuss it in a free consultation.",
      buttons: [["Book free consultation", "contact.html"]] },
    { keys: ["mobile", "phone", "responsive", "android", "iphone"],
      reply: "Yes, every website is designed for phones first and tested on Android and iPhone." },
    { keys: ["content", "photo", "image", "text", "logo", "write"],
      reply: "No problem if you don't have content. I can write clear text for your pages and suggest good free photos for your business." },
    { keys: ["book", "booking", "contact", "call", "talk", "whatsapp", "number", "email", "reach", "consult", "meet", "speak"],
      reply: "The consultation is free. Fill in the short form on the contact page, and then you can chat on WhatsApp or call directly.",
      buttons: [["Book free consultation", "contact.html"], ["WhatsApp", "#whatsapp"]] },
    { keys: ["usa", "america", "united states", "abroad", "outside india", "international"],
      reply: "Yes, I work with clients in both India and the United States. US prices are shown in dollars on the pricing page.",
      buttons: [["See pricing", "pricing.html"]] },
    { keys: ["hi", "hello", "hey", "namaste", "good morning", "good evening", "hii"],
      reply: "Hello! How can I help you today? You can ask about prices, delivery time, payment or anything else." },
    { keys: ["thank", "thanks", "ok", "okay", "great", "nice", "cool"],
      reply: "You're welcome! When you are ready, book a free consultation and I'll get back to you within 24 hours.",
      buttons: [["Book free consultation", "contact.html"]] }
  ];
  const FALLBACK = {
    reply: "Good question! The best way to get an exact answer is a free consultation. Fill in the short form and I'll reply within 24 hours.",
    buttons: [["Book free consultation", "contact.html"], ["WhatsApp", "#whatsapp"]]
  };

  function findAnswer(text) {
    const t = " " + text.toLowerCase().replace(/[?!.,]/g, " ") + " ";
    let best = null, bestScore = 0;
    ANSWERS.forEach(function (a) {
      let score = 0;
      a.keys.forEach(function (k) {
        const short = k.length <= 3 && /^[a-z]+$/.test(k);
        if (short ? t.indexOf(" " + k + " ") !== -1 : t.indexOf(k) !== -1) score += k.length > 4 ? 2 : 1;
      });
      if (score > bestScore) { bestScore = score; best = a; }
    });
    return best || FALLBACK;
  }

  /* ---------- A booking made by the AI ---------- */
  function bookingText(b) {
    return [
      "New consultation booking (from LR Web Studio website)",
      "Name: " + b.name,
      "Phone: " + b.phone,
      b.email ? "Email: " + b.email : "",
      "Business: " + (b.business_name ? b.business_name + " (" + b.business_type + ")" : b.business_type),
      "Needs: " + b.requirements,
      "Location: " + b.location,
      "Best time to contact: " + b.preferred_time
    ].filter(Boolean).join("\n");
  }

  // Email the booking to the studio, the same way the contact form does
  function emailBooking(b) {
    return fetch("https://formsubmit.co/ajax/" + SETTINGS.email, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        _subject: "New AI booking - " + b.name,
        _template: "table",
        source: "AI Assistant",
        name: b.name,
        phone: b.phone,
        email: b.email || "-",
        business: b.business_name ? b.business_name + " (" + b.business_type + ")" : b.business_type,
        message: b.requirements,
        location: b.location,
        preferred_time: b.preferred_time
      })
    }).catch(function () { /* the WhatsApp button still works */ });
  }

  function bookingCard(b) {
    const card = document.createElement("div");
    card.className = "booking";
    const title = document.createElement("strong");
    title.className = "booking__title";
    title.textContent = "Consultation booked";
    card.appendChild(title);

    const list = document.createElement("dl");
    [["Name", b.name], ["Phone", b.phone], ["Email", b.email],
     ["Business", b.business_name ? b.business_name + " (" + b.business_type + ")" : b.business_type],
     ["Needs", b.requirements], ["Location", b.location], ["Best time", b.preferred_time]]
      .forEach(function (row) {
        if (!row[1]) return;
        const dt = document.createElement("dt"); dt.textContent = row[0];
        const dd = document.createElement("dd"); dd.textContent = row[1];
        list.appendChild(dt); list.appendChild(dd);
      });
    card.appendChild(list);

    const wa = document.createElement("a");
    wa.className = "btn btn--whatsapp btn--block";
    wa.href = "https://wa.me/" + SETTINGS.whatsapp + "?text=" + encodeURIComponent(bookingText(b));
    wa.target = "_blank";
    wa.rel = "noopener";
    wa.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21l1.7-4.9A9 9 0 1 1 8 19.6z"/><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .9a5 5 0 0 1-2.3-2.3l.9-1-1-2z"/></svg>';
    wa.appendChild(document.createTextNode("Send on WhatsApp"));
    card.appendChild(wa);

    const call = document.createElement("a");
    call.className = "booking__call";
    call.href = "tel:" + SETTINGS.phone;
    call.textContent = "Or call us now";
    card.appendChild(call);
    return card;
  }

  function handleBooking(b, body) {
    // Booking counts as filling the form: WhatsApp chat and calling are now open
    localStorage.setItem("lr_form_sent", "yes");
    emailBooking(b);
    window.dispatchEvent(new CustomEvent("lr-booking", { detail: b }));
    const old = body.querySelector(".booking");
    if (old) old.remove(); // an updated booking replaces the earlier one
    body.appendChild(bookingCard(b));
    body.scrollTop = body.scrollHeight;
  }

  /* ---------- One chat (used by the floating panel and the AI Assistant page) ---------- */
  function setupChat(root, opts) {
    const body = root.querySelector(".chat__body");
    const quick = root.querySelector(".chat__quick");
    const chatForm = root.querySelector(".chat__form");
    const input = chatForm.querySelector("input");
    const history = []; // conversation sent to the AI (visitor + assistant turns)
    let savedBooking = null; // booking already saved in this chat (so the AI never saves it twice)

    function addMsg(text, who, buttons) {
      const m = document.createElement("div");
      m.className = "chat__msg chat__msg--" + who;
      m.textContent = text; // safe: never treated as code
      if (buttons) {
        const row = document.createElement("div");
        row.className = "chat__links";
        buttons.forEach(function (b) {
          const a = document.createElement("a");
          a.textContent = b[0];
          if (b[1] === "#whatsapp") {
            a.href = "#";
            a.addEventListener("click", function (e) { e.preventDefault(); openWhatsApp(); });
          } else if (b[1] === "#book") {
            a.href = "#";
            a.addEventListener("click", function (e) { e.preventDefault(); ask(b[2]); });
          } else {
            a.href = b[1];
          }
          row.appendChild(a);
        });
        m.appendChild(row);
      }
      body.appendChild(m);
      body.scrollTop = body.scrollHeight;
    }

    function showTyping() {
      const typing = document.createElement("div");
      typing.className = "chat__msg chat__msg--bot chat__typing";
      typing.innerHTML = '<span class="chat__dots"><i></i><i></i><i></i></span><span class="chat__thinking">Thinking</span>';
      body.appendChild(typing);
      body.scrollTop = body.scrollHeight;
      return typing;
    }

    // Offline answer from the built-in list
    function localReply(text) {
      const a = findAnswer(text);
      addMsg(a.reply, "bot", a.buttons);
      history.push({ role: "assistant", content: a.reply });
    }

    function botReply(text) {
      history.push({ role: "user", content: text });
      const typing = showTyping();

      if (!SETTINGS.aiChatUrl) {
        setTimeout(function () { typing.remove(); localReply(text); }, 650);
        return;
      }

      input.disabled = true;
      function callAI() {
        return fetch(SETTINGS.aiChatUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: history.slice(-30),
            profile: lrUser() ? { name: lrUser().name, email: lrUser().email } : undefined,
            saved: savedBooking || undefined
          })
        }).then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); });
      }
      // If the first try fails (weak internet, busy server), wait a moment and try once more
      callAI()
        .then(function (r) {
          if (r.ok && r.data.reply) return r;
          throw new Error("retry");
        })
        .catch(function () { return new Promise(function (ok) { setTimeout(ok, 1200); }).then(callAI); })
        .then(function (r) {
          typing.remove();
          if (!r.ok || !r.data.reply) throw new Error(r.data.error || "No reply");
          const reply = r.data.reply;
          history.push({ role: "assistant", content: reply });
          if (r.data.booking) {
            savedBooking = r.data.booking;
            addMsg(reply, "bot");
            handleBooking(r.data.booking, body);
          } else {
            const offerBooking = !opts.isPage && /consult|book/i.test(reply);
            addMsg(reply, "bot", offerBooking ? [["Book with AI Assistant", "assistant.html"]] : null);
          }
        })
        .catch(function () {
          typing.remove();
          localReply(text); // AI not reachable: use the built-in answers instead
        })
        .finally(function () {
          input.disabled = Boolean(root.querySelector(".chat__gate"));
          if (window.innerWidth > 760) input.focus();
        });
    }

    function ask(text) {
      text = text.trim();
      if (!text) return;
      addMsg(text, "user");
      botReply(text);
    }

    opts.quick.forEach(function (q) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = q[0];
      b.addEventListener("click", function () { ask(q[1]); });
      quick.appendChild(b);
    });

    chatForm.addEventListener("submit", function (e) {
      e.preventDefault();
      ask(input.value);
      input.value = "";
    });

    return { addMsg: addMsg, input: input, ask: ask };
  }

  /* ---------- AI Assistant page: full-size chat, no floating chat button ---------- */
  const pageChat = document.getElementById("assistant-chat");
  if (pageChat) {
    const chat = setupChat(pageChat, {
      isPage: true,
      quick: [["Book a consultation", "I want to book a free consultation"], ["Prices", "What are your prices?"],
              ["How long does it take?", "How long does it take?"], ["See your work", "Can I see websites you have built?"]]
    });
    chat.addMsg("Hi! I'm the LR Web Studio assistant. I can answer your questions or book a free consultation for you. What would you like to do?", "bot",
      [["Book a free consultation", "#book", "I want to book a free consultation"]]);
    return;
  }

  /* ---------- Floating AI button (every other page): opens the AI Assistant page ---------- */
  const chatBtn = document.createElement("a");
  chatBtn.className = "fab fab--chat";
  chatBtn.href = "assistant.html";
  chatBtn.setAttribute("aria-label", "Open AI Assistant");
  chatBtn.innerHTML =
    '<svg class="fab__open" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h.01M12 10h.01M16 10h.01"/></svg>' +
    '<span class="fab__label">AI Assistant</span>';
  document.body.appendChild(chatBtn);
});
