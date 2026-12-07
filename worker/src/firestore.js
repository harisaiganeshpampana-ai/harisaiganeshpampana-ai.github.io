// Save bookings to Firebase Firestore from the Worker, using a Firebase service account.
// The service account JSON is stored as the secret FIREBASE_SA (never in files).

let cached = { token: "", exp: 0 };

function b64url(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function accessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  if (cached.token && cached.exp - 60 > now) return cached.token;

  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(header + "." + claims));
  const jwt = header + "." + claims + "." + b64url(sig);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + jwt,
  });
  if (!res.ok) throw new Error("Google token error " + res.status + " " + (await res.text()));
  const data = await res.json();
  cached = { token: data.access_token, exp: now + (data.expires_in || 3600) };
  return cached.token;
}

export async function saveBooking(env, booking, extra = {}) {
  if (!env.FIREBASE_SA) {
    console.warn("FIREBASE_SA not set: booking not saved to admin portal");
    return false;
  }
  const sa = JSON.parse(String(env.FIREBASE_SA).trim());
  const token = await accessToken(sa);
  const doc = { ...booking, ...extra, status: "booked", uid: extra.uid || "whatsapp:" + (extra.whatsapp || booking.phone || "") };
  const fields = {};
  for (const [k, v] of Object.entries(doc)) fields[k] = { stringValue: String(v ?? "") };
  fields.createdAt = { timestampValue: new Date().toISOString() };

  const res = await fetch(
    `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/bookings`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fields }),
    }
  );
  if (!res.ok) throw new Error("Firestore error " + res.status + " " + (await res.text()));
  return true;
}
