/* =========================================================
   LR Web Studio - Login (Google + email) with Firebase
   The Firebase settings live in script.js (SETTINGS.firebase).
   You do not need to change anything in this file.
   ========================================================= */

const CFG = (typeof SETTINGS !== "undefined" && SETTINGS.firebase) || {};
// Google accounts that can open the admin portal (must match the Firestore rules)
const ADMIN_EMAILS = ["lrwebstudioservice@gmail.com"];
const enabled = Boolean(CFG.apiKey && CFG.projectId);
const $ = (id) => document.getElementById(id);
const page = (location.pathname.split("/").pop() || "index.html").toLowerCase();

// Shared state that script.js reads (WhatsApp button, chat, contact page)
window.lrAuth = { enabled, ready: !enabled, user: null };

// Where to go after logging in: only pages of this website
function nextPage() {
  const next = new URLSearchParams(location.search).get("next") || "";
  return /^[a-z-]+\.html$/.test(next) && next !== "login.html" ? next : "account.html";
}

if (!enabled) {
  // Login is not switched on yet: keep the site working the old way
  if ($("auth-off")) {
    $("auth-off").hidden = false;
    document.querySelectorAll("#auth-form input, #auth-form button, .js-google").forEach((el) => (el.disabled = true));
  }
  if ($("account-off")) $("account-off").hidden = false;
} else {
  start();
}

async function start() {
  const V = "10.12.2";
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
  ]);

  const app = initializeApp(CFG);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  document.documentElement.classList.add("has-auth");

  const google = new A.GoogleAuthProvider();
  google.setCustomParameters({ prompt: "select_account" });

  async function googleLogin(statusEl) {
    try {
      await A.signInWithPopup(auth, google);
    } catch (e) {
      if (statusEl) showError(statusEl, e);
    }
  }

  document.querySelectorAll(".js-google").forEach((btn) =>
    btn.addEventListener("click", () => googleLogin($("auth-status") || btn.parentElement.querySelector(".form__status")))
  );

  /* ---------- AI booking: save it to the customer's account ---------- */
  window.addEventListener("lr-booking", async (ev) => {
    const user = auth.currentUser;
    if (!user) return;
    const b = ev.detail || {};
    try {
      await F.addDoc(F.collection(db, "bookings"), {
        uid: user.uid,
        account_email: user.email || "",
        name: String(b.name || ""),
        phone: String(b.phone || ""),
        email: String(b.email || ""),
        business_name: String(b.business_name || ""),
        business_type: String(b.business_type || ""),
        requirements: String(b.requirements || ""),
        location: String(b.location || ""),
        preferred_time: String(b.preferred_time || ""),
        status: "booked",
        createdAt: F.serverTimestamp(),
      });
    } catch (e) {
      console.warn("Could not save booking to account", e);
    }
  });

  /* ---------- React to logging in and out ---------- */
  A.onAuthStateChanged(auth, (user) => {
    window.lrAuth.user = user
      ? { name: user.displayName || "", email: user.email || "", uid: user.uid }
      : null;
    window.lrAuth.ready = true;
    window.dispatchEvent(new CustomEvent("lr-auth-change"));

    if (user) {
      F.setDoc(
        F.doc(db, "users", user.uid),
        {
          name: user.displayName || "",
          email: user.email || "",
          joined: user.metadata.creationTime || "",
          lastLogin: F.serverTimestamp(),
        },
        { merge: true }
      ).catch(() => {});
    }

    // Header link: "Log in" or "My account"
    document.querySelectorAll(".js-login-link").forEach((a) => {
      a.href = user ? "account.html" : "login.html" + (page !== "index.html" ? "?next=" + page : "");
      a.querySelector("span").textContent = user ? "My account" : "Log in";
      if (page === "account.html" || page === "login.html") a.setAttribute("aria-current", "page");
    });

    if (page === "admin.html") return adminPage(user);
    if (page === "login.html") return loginPage(user);
    if (page === "account.html") return accountPage(user);
    if (page === "assistant.html") return assistantPage(user);
    if (page === "contact.html") return contactPage(user);
  });

  /* ---------- Login page ---------- */
  let loginReady = false;
  function loginPage(user) {
    if (user) {
      location.replace(nextPage());
      return;
    }
    if (loginReady) return;
    loginReady = true;

    const form = $("auth-form");
    const status = $("auth-status");
    const submit = $("auth-submit");
    let mode = "login";

    const why = new URLSearchParams(location.search).get("for");
    if (why === "whatsapp") $("auth-lead").textContent = "Please log in first. WhatsApp chat and calls open right after.";

    document.querySelectorAll(".auth__tab").forEach((tab) =>
      tab.addEventListener("click", () => {
        mode = tab.dataset.mode;
        document.querySelectorAll(".auth__tab").forEach((t) => {
          t.classList.toggle("is-active", t === tab);
          t.setAttribute("aria-selected", t === tab);
        });
        $("row-name").hidden = mode !== "signup";
        $("auth-forgot").hidden = mode === "signup";
        $("auth-password").autocomplete = mode === "signup" ? "new-password" : "current-password";
        submit.textContent = mode === "signup" ? "Create account" : "Log in";
        $("auth-title").textContent = mode === "signup" ? "Create your account" : "Log in to LR Web Studio";
        clear(status);
      })
    );

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      clear(status);
      const email = $("auth-email").value.trim();
      const password = $("auth-password").value;
      const name = $("auth-name").value.trim();
      if (!email || !$("auth-email").checkValidity()) return say(status, "Please enter a valid email address.", true);
      if (password.length < 6) return say(status, "Password must be at least 6 characters.", true);
      if (mode === "signup" && !name) return say(status, "Please enter your name.", true);

      submit.disabled = true;
      try {
        if (mode === "signup") {
          const cred = await A.createUserWithEmailAndPassword(auth, email, password);
          await A.updateProfile(cred.user, { displayName: name });
          A.sendEmailVerification(cred.user).catch(() => {});
        } else {
          await A.signInWithEmailAndPassword(auth, email, password);
        }
      } catch (err) {
        showError(status, err);
      } finally {
        submit.disabled = false;
      }
    });

    $("auth-forgot").addEventListener("click", async () => {
      clear(status);
      const email = $("auth-email").value.trim();
      if (!email || !$("auth-email").checkValidity()) return say(status, "Type your email above first, then tap Forgot password.", true);
      try {
        await A.sendPasswordResetEmail(auth, email);
        say(status, "We sent a password reset link to " + email + ". Check your inbox.");
      } catch (err) {
        showError(status, err);
      }
    });
  }

  /* ---------- My account page ---------- */
  function accountPage(user) {
    if (!user) {
      location.replace("login.html?next=account.html");
      return;
    }
    $("account").hidden = false;
    const name = user.displayName || (user.email || "").split("@")[0];
    $("acc-name").textContent = "Hi, " + name;
    $("acc-email").textContent = user.email || "";
    $("acc-avatar").textContent = (name.charAt(0) || "?").toUpperCase();
    $("acc-logout").onclick = async () => {
      await A.signOut(auth);
      location.href = "index.html";
    };
    loadBookings(user);
  }

  const STEPS = [
    ["booked", "Booked"],
    ["advance_paid", "Advance paid"],
    ["ready", "Website ready"],
    ["completed", "Balance paid & live"],
  ];

  async function loadBookings(user) {
    const box = $("acc-bookings");
    try {
      const snap = await F.getDocs(F.query(F.collection(db, "bookings"), F.where("uid", "==", user.uid)));
      const items = snap.docs.map((d) => d.data());
      items.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      box.textContent = "";
      if (!items.length) {
        const empty = document.createElement("div");
        empty.className = "account__empty";
        empty.innerHTML = "<p>No projects yet. Book a free consultation with our AI assistant and it will appear here.</p>";
        const a = document.createElement("a");
        a.className = "btn";
        a.href = "assistant.html";
        a.textContent = "Book with AI Assistant";
        empty.appendChild(a);
        box.appendChild(empty);
        return;
      }
      items.forEach((b) => box.appendChild(projectCard(b)));
    } catch (e) {
      box.innerHTML = '<p class="account__empty">Could not load your projects right now. Please refresh the page.</p>';
    }
  }

  function projectCard(b) {
    const card = document.createElement("article");
    card.className = "project";
    const title = document.createElement("h3");
    title.textContent = b.business_name ? b.business_name + " (" + b.business_type + ")" : b.business_type || "Website project";
    const meta = document.createElement("p");
    meta.className = "project__meta";
    const date = b.createdAt?.seconds ? new Date(b.createdAt.seconds * 1000).toLocaleDateString() : "";
    meta.textContent = [b.location, date ? "Booked on " + date : ""].filter(Boolean).join(" · ");
    const needs = document.createElement("p");
    needs.className = "project__needs";
    needs.textContent = b.requirements || "";

    const current = Math.max(0, STEPS.findIndex((s) => s[0] === b.status));
    const steps = document.createElement("ol");
    steps.className = "project__steps";
    STEPS.forEach((s, i) => {
      const li = document.createElement("li");
      li.textContent = s[1];
      if (i <= current) li.classList.add("is-done");
      if (i === current) li.classList.add("is-current");
      steps.appendChild(li);
    });

    const next = document.createElement("div");
    next.className = "project__next";
    const NEXT = {
      booked: ["Next step: pay the 50% advance to start your website.", "Pay advance"],
      advance_paid: ["We are building your website. We will message you when it is ready to review.", ""],
      ready: ["Your website is ready. Pay the 50% balance and it goes live.", "Pay balance"],
      completed: ["Your website is live. Thank you for working with LR Web Studio!", ""],
    }[b.status] || ["We will contact you soon.", ""];
    const text = document.createElement("p");
    text.textContent = NEXT[0];
    next.appendChild(text);
    if (NEXT[1]) {
      const a = document.createElement("a");
      a.className = "btn btn--small";
      a.href = "pay.html";
      a.textContent = NEXT[1];
      next.appendChild(a);
    }

    card.append(title, meta, needs, steps, next);
    if (b.studio_message) {
      const msg = document.createElement("div");
      msg.className = "project__msg";
      const label = document.createElement("strong");
      label.textContent = "Message from LR Web Studio";
      const body = document.createElement("p");
      body.textContent = b.studio_message;
      msg.append(label, body);
      card.appendChild(msg);
    }
    return card;
  }

  /* ---------- Admin portal ---------- */
  let adminWired = false;
  function adminPage(user) {
    const gate = $("admin-gate");
    const panel = $("admin");
    const status = $("admin-status");
    if (!adminWired) {
      adminWired = true;
      $("admin-google").addEventListener("click", () => googleLogin(status));
      $("admin-switch").addEventListener("click", async () => {
        await A.signOut(auth);
        googleLogin(status);
      });
      $("admin-logout").addEventListener("click", async () => {
        await A.signOut(auth);
        location.reload();
      });
      $("admin-refresh").addEventListener("click", () => loadAdmin());
      $("admin-search").addEventListener("input", renderBookings);
      $("admin-filter").addEventListener("change", renderBookings);
      document.querySelectorAll(".admin__tab").forEach((tab) =>
        tab.addEventListener("click", () => {
          document.querySelectorAll(".admin__tab").forEach((t) => {
            t.classList.toggle("is-active", t === tab);
            t.setAttribute("aria-selected", t === tab);
          });
          $("tab-bookings").hidden = tab.dataset.tab !== "bookings";
          $("tab-customers").hidden = tab.dataset.tab !== "customers";
        })
      );
    }

    const isAdmin = user && ADMIN_EMAILS.includes((user.email || "").toLowerCase());
    gate.hidden = Boolean(isAdmin);
    panel.hidden = !isAdmin;
    $("admin-switch").hidden = !user || isAdmin;
    $("admin-google").hidden = Boolean(user) && !isAdmin;
    if (!user) {
      $("admin-gate-text").textContent = "Sign in with the LR Web Studio admin Google account.";
      return;
    }
    if (!isAdmin) {
      $("admin-gate-text").textContent = "The account " + (user.email || "") + " does not have admin access.";
      return;
    }
    $("admin-who").textContent = "Signed in as " + user.email;
    loadAdmin();
  }

  let ADMIN_BOOKINGS = [];
  let ADMIN_USERS = [];

  async function loadAdmin() {
    $("admin-bookings").innerHTML = '<p class="account__empty">Loading...</p>';
    try {
      const [bs, us] = await Promise.all([
        F.getDocs(F.collection(db, "bookings")),
        F.getDocs(F.collection(db, "users")),
      ]);
      ADMIN_BOOKINGS = bs.docs.map((d) => ({ id: d.id, ...d.data() }));
      ADMIN_BOOKINGS.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      ADMIN_USERS = us.docs.map((d) => ({ id: d.id, ...d.data() }));
      ADMIN_USERS.sort((a, b) => (b.lastLogin?.seconds || 0) - (a.lastLogin?.seconds || 0));
      renderStats();
      renderBookings();
      renderCustomers();
    } catch (e) {
      $("admin-bookings").innerHTML =
        '<p class="account__empty">Could not load data. Make sure the new database rules are published in Firebase, then press Refresh.</p>';
    }
  }

  const STATUS_LABEL = { booked: "Booked", advance_paid: "Advance paid", ready: "Website ready", completed: "Completed" };

  function renderStats() {
    const count = (st) => ADMIN_BOOKINGS.filter((b) => (b.status || "booked") === st).length;
    const stats = [
      ["Total bookings", ADMIN_BOOKINGS.length],
      ["New (advance due)", count("booked")],
      ["In progress", count("advance_paid")],
      ["Ready (balance due)", count("ready")],
      ["Completed", count("completed")],
      ["Customers", ADMIN_USERS.length],
    ];
    const box = $("admin-stats");
    box.textContent = "";
    stats.forEach(([label, n]) => {
      const d = document.createElement("div");
      d.className = "admin__stat";
      const b = document.createElement("b");
      b.textContent = n;
      const sp = document.createElement("span");
      sp.textContent = label;
      d.append(b, sp);
      box.appendChild(d);
    });
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function renderBookings() {
    const q = $("admin-search").value.trim().toLowerCase();
    const f = $("admin-filter").value;
    const list = ADMIN_BOOKINGS.filter((b) => {
      if (f && (b.status || "booked") !== f) return false;
      if (!q) return true;
      return [b.name, b.phone, b.email, b.account_email, b.business_name, b.business_type, b.location, b.requirements]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
    const box = $("admin-bookings");
    box.textContent = "";
    if (!list.length) {
      box.appendChild(el("p", "account__empty", ADMIN_BOOKINGS.length ? "No bookings match." : "No bookings yet."));
      return;
    }
    list.forEach((b) => box.appendChild(bookingRow(b)));
  }

  function bookingRow(b) {
    const card = el("article", "admin-card");
    const head = el("div", "admin-card__head");
    const left = el("div");
    const h3 = el("h3", "", b.name || "No name");
    const src = b.source === "whatsapp" ? ["wa", "WhatsApp"] : b.source === "contact form" ? ["form", "Contact form"] : ["web", "Website"];
    h3.appendChild(el("span", "admin-source admin-source--" + src[0], src[1]));
    left.appendChild(h3);
    const date = b.createdAt?.seconds ? new Date(b.createdAt.seconds * 1000).toLocaleString() : "";
    left.appendChild(el("p", "admin-card__date", date));
    const badge = el("span", "admin-badge admin-badge--" + (b.status || "booked"), STATUS_LABEL[b.status] || "Booked");
    head.append(left, badge);

    const grid = el("dl", "admin-card__grid");
    const add = (k, v, href) => {
      if (!v) return;
      grid.appendChild(el("dt", "", k));
      const dd = el("dd");
      if (href) {
        const a = el("a", "", v);
        a.href = href;
        if (href.startsWith("http")) {
          a.target = "_blank";
          a.rel = "noopener";
        }
        dd.appendChild(a);
      } else dd.textContent = v;
      grid.appendChild(dd);
    };
    const digits = String(b.phone || "").replace(/\D/g, "");
    add("Phone", b.phone, digits ? "tel:+" + digits : "");
    add("Email", b.email, b.email ? "mailto:" + b.email : "");
    add("Account", b.account_email, b.account_email && b.account_email !== b.email ? "mailto:" + b.account_email : "");
    add("Business", b.business_name ? b.business_name + (b.business_type ? " (" + b.business_type + ")" : "") : b.business_type);
    add("Needs", b.requirements);
    add("Location", b.location);
    add("Best time", b.preferred_time);

    const quick = el("div", "admin-card__quick");
    if (digits) {
      const wa = el("a", "btn btn--whatsapp btn--small", "WhatsApp");
      wa.href = "https://wa.me/" + digits + "?text=" + encodeURIComponent("Hi " + (b.name || "") + ", this is LR Web Studio about your website booking.");
      wa.target = "_blank";
      wa.rel = "noopener";
      const call = el("a", "btn btn--ghost btn--small", "Call");
      call.href = "tel:+" + digits;
      quick.append(wa, call);
    }

    const form = el("div", "admin-card__edit");
    const sel = el("select");
    sel.setAttribute("aria-label", "Project status");
    Object.entries(STATUS_LABEL).forEach(([v, label]) => {
      const o = el("option", "", label);
      o.value = v;
      if ((b.status || "booked") === v) o.selected = true;
      sel.appendChild(o);
    });
    const msg = el("textarea");
    msg.rows = 2;
    msg.maxLength = 500;
    msg.placeholder = "Message to the customer (shows on their My account page)";
    msg.value = b.studio_message || "";
    const save = el("button", "btn btn--small", "Save");
    save.type = "button";
    const del = el("button", "admin-card__delete", "Delete");
    del.type = "button";
    const note = el("span", "admin-card__note");

    save.addEventListener("click", async () => {
      save.disabled = true;
      note.textContent = "Saving...";
      try {
        await F.updateDoc(F.doc(db, "bookings", b.id), {
          status: sel.value,
          studio_message: msg.value.trim(),
          updatedAt: F.serverTimestamp(),
        });
        b.status = sel.value;
        b.studio_message = msg.value.trim();
        badge.className = "admin-badge admin-badge--" + b.status;
        badge.textContent = STATUS_LABEL[b.status];
        note.textContent = "Saved";
        renderStats();
      } catch (e) {
        note.textContent = "Could not save. Check the database rules.";
      } finally {
        save.disabled = false;
      }
    });

    del.addEventListener("click", async () => {
      if (!confirm("Delete the booking from " + (b.name || "this customer") + "? This cannot be undone.")) return;
      try {
        await F.deleteDoc(F.doc(db, "bookings", b.id));
        ADMIN_BOOKINGS = ADMIN_BOOKINGS.filter((x) => x.id !== b.id);
        renderStats();
        renderBookings();
      } catch (e) {
        note.textContent = "Could not delete.";
      }
    });

    const row = el("div", "admin-card__actions");
    row.append(sel, save, note, del);
    form.append(msg, row);

    card.append(head, grid, quick, form);
    return card;
  }

  function renderCustomers() {
    const box = $("admin-customers");
    box.textContent = "";
    if (!ADMIN_USERS.length) {
      box.appendChild(el("p", "account__empty", "No customers yet."));
      return;
    }
    const table = el("table", "admin-table");
    const thead = el("thead");
    const hr = el("tr");
    ["Name", "Email", "Joined", "Last login", "Bookings"].forEach((h) => hr.appendChild(el("th", "", h)));
    thead.appendChild(hr);
    const tbody = el("tbody");
    ADMIN_USERS.forEach((u) => {
      const tr = el("tr");
      const n = ADMIN_BOOKINGS.filter((b) => b.uid === u.id).length;
      const joined = u.joined ? new Date(u.joined).toLocaleDateString() : "";
      const last = u.lastLogin?.seconds ? new Date(u.lastLogin.seconds * 1000).toLocaleString() : "";
      [u.name || "-", u.email || "-", joined, last, String(n)].forEach((v) => tr.appendChild(el("td", "", v)));
      tbody.appendChild(tr);
    });
    table.append(thead, tbody);
    const wrap = el("div", "admin-table__wrap");
    wrap.appendChild(table);
    box.appendChild(wrap);
  }

  /* ---------- AI Assistant page: log in to chat ---------- */
  function assistantPage(user) {
    const chat = $("assistant-chat");
    if (!chat) return;
    const input = chat.querySelector(".chat__form input");
    let gate = chat.querySelector(".chat__gate");
    if (user) {
      if (gate) gate.remove();
      input.disabled = false;
      return;
    }
    input.disabled = true;
    if (gate) return;
    gate = document.createElement("div");
    gate.className = "chat__gate";
    gate.innerHTML =
      '<img src="logo-icon.svg" width="40" height="42" alt="">' +
      "<h3>Log in to chat with our AI assistant</h3>" +
      "<p>It takes a few seconds. Then you can ask anything, book a free consultation, and chat or call us on WhatsApp.</p>";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-google";
    btn.innerHTML = GOOGLE_ICON + "Continue with Google";
    const status = document.createElement("p");
    status.className = "form__status";
    btn.addEventListener("click", () => googleLogin(status));
    const email = document.createElement("a");
    email.className = "chat__gate-email";
    email.href = "login.html?next=assistant.html";
    email.textContent = "Use email instead";
    gate.append(btn, email, status);
    chat.appendChild(gate);
  }

  /* ---------- Contact page: logged-in visitors get WhatsApp and call ---------- */
  function contactPage(user) {
    const unlocked = $("unlocked");
    const form = $("contact-form");
    if (!unlocked || !form) return;
    if (user) {
      form.hidden = true;
      unlocked.hidden = false;
    }
  }
}

const GOOGLE_ICON =
  '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

/* ---------- Small helpers ---------- */
function say(el, text, isError) {
  el.textContent = text;
  el.classList.toggle("is-error", Boolean(isError));
}
function clear(el) {
  if (el) say(el, "");
}
function showError(el, e) {
  const code = (e && e.code) || "";
  const MSG = {
    "auth/invalid-credential": "Wrong email or password. Please try again.",
    "auth/wrong-password": "Wrong email or password. Please try again.",
    "auth/user-not-found": "No account with this email. Tap Create account.",
    "auth/email-already-in-use": "An account with this email already exists. Tap Log in instead.",
    "auth/weak-password": "Please choose a stronger password (at least 6 characters).",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/too-many-requests": "Too many tries. Please wait a few minutes and try again.",
    "auth/network-request-failed": "No internet connection. Please check and try again.",
    "auth/popup-blocked": "Your browser blocked the Google window. Please allow pop-ups and try again.",
    "auth/unauthorized-domain": "Login is not allowed on this web address yet.",
  };
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
  say(el, MSG[code] || "Something went wrong. Please try again.", true);
}
