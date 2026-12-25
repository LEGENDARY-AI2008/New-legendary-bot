// LËGĒNDÃRY BØT — Checkban (.checkban / .cban)
const axios = require("axios");
const { parsePhoneNumberFromString: parseIntl } = require("libphonenumber-js/max");

async function postBanStatus(url, number, headers = {}) {
  let { data } = await axios.post(
    url,
    { number },
    {
      timeout: 25000,
      headers: { "Content-Type": "application/json", ...headers },
    }
  );
  data = JSON.parse(JSON.stringify(data, (k, v) => /token|secret|password|authorization|api[_-]?key/i.test(k) ? undefined : v));
  const inner =
    data?.full?.result || data?.result || data?.data?.result || data?.data || data;
  const usable =
    data &&
    data.ok !== false &&
    (data.banStatus ||
      inner?.status ||
      data.status ||
      data.isBanned !== undefined ||
      inner?.isBanned !== undefined);
  if (!usable)
    throw new Error(data?.error || data?.message || "No usable response");
  const { full, ...rest } = data;
  return {
    ...rest,
    ...inner,
    status: data.banStatus || inner.status || data.status,
    isNeedOfficialWa: data.officialWhatsApp ?? inner.isNeedOfficialWa,
    phone: full?.phone || data.phone || inner.phone,
    banInfo: inner.banInfo || data.banInfo,
  };
}

async function fetchBanStatus(number) {
  try {
    return await postBanStatus(
      "https://api.venomtechwrld.name.ng/check/status",
      number
    );
  } catch (ownError) {
    try {
      return await postBanStatus(
        "https://wastatus-8mg57tmn.manus.space/v1/guest-status",
        number,
        {
          Origin: "https://app8814155035.tgcloud.ai",
          Referer: "https://app8814155035.tgcloud.ai/",
        }
      );
    } catch (manusError) {
      throw new Error(
        `Own API failed (${ownError.response?.data?.error || ownError.message}); ` +
          `fallback failed (${manusError.response?.data?.error || manusError.message})`
      );
    }
  }
}

const digits = (v) => String(v || "").replace(/\D/g, "");
const jidDigits = (v) => digits(String(v || "").split("@")[0].split(":")[0]);
const cleanJid = (v) =>
  typeof v === "string" ? v.trim().replace(/:\d+@/, "@") : "";

const pnFromJid = (v) => {
  const jid = cleanJid(v);
  return jid.endsWith("@s.whatsapp.net") ? digits(jid.split("@")[0]) : "";
};
const isLid = (v) => cleanJid(v).endsWith("@lid");

function validPhone(value, lidDigits) {
  const d = jidDigits(value);
  if (!d || d === lidDigits || d.length < 7 || d.length > 15) return "";
  try {
    const p = parseIntl(`+${d}`);
    return p && p.isValid() ? p.number.replace(/\D/g, "") : "";
  } catch {
    return "";
  }
}

function pnFromValue(value, lidDigits, bareOk = false, depth = 0) {
  if (value == null || depth > 4) return "";
  if (typeof value === "string" || typeof value === "number") {
    const s = String(value).trim();
    if (pnFromJid(s)) return validPhone(s, lidDigits) || pnFromJid(s);
    if (s.includes("@")) return "";
    return bareOk ? validPhone(s, lidDigits) : "";
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = pnFromValue(item, lidDigits, bareOk, depth + 1);
      if (found) return found;
    }
    return "";
  }
  if (typeof value === "object") {
    const fields = [
      "phoneNumber", "pn", "phone", "participantPn", "senderPn",
      "participantAlt", "remoteJidAlt", "jid", "id", "participant",
      "remoteJid", "user", "number",
    ];
    for (const field of fields) {
      if (value[field] == null) continue;
      const found = pnFromValue(
        value[field],
        lidDigits,
        ["phoneNumber", "pn", "phone", "number"].includes(field),
        depth + 1
      );
      if (found) return found;
    }
  }
  return "";
}

const ID_FIELDS = [
  "jid", "id", "lid", "lidJid", "participant", "participantLid",
  "remoteJid", "sender", "user", "phoneNumber", "pn",
];

function pnFromRecord(record, lidDigits, keyHint) {
  if (!record || typeof record !== "object") {
    return keyHint && jidDigits(keyHint) === lidDigits
      ? pnFromValue(record, lidDigits, true)
      : "";
  }
  const ids = [keyHint, ...ID_FIELDS.map((f) => record[f])].filter(Boolean);
  if (!ids.some((id) => jidDigits(id) === lidDigits)) return "";
  return pnFromValue(record, lidDigits);
}

function pnFromCollection(collection, lidDigits, depth = 0) {
  if (!collection || depth > 3) return "";
  if (collection.participants) {
    const found = pnFromCollection(collection.participants, lidDigits, depth + 1);
    if (found) return found;
  }
  let entries = [];
  if (collection instanceof Map) entries = [...collection.entries()];
  else if (Array.isArray(collection)) entries = collection.map((v) => [null, v]);
  else if (typeof collection === "object") entries = Object.entries(collection);
  else return pnFromValue(collection, lidDigits);
  for (const [key, value] of entries) {
    const found = pnFromRecord(value, lidDigits, key);
    if (found) return found;
    if (value && typeof value === "object" && value.participants) {
      const nested = pnFromCollection(value.participants, lidDigits, depth + 1);
      if (nested) return nested;
    }
  }
  return "";
}

async function attempt(fn) {
  try {
    return await fn();
  } catch {
    return null;
  }
}

function findContextInfo(obj, depth = 0, seen = new Set()) {
  if (!obj || typeof obj !== "object" || depth > 6 || seen.has(obj)) return null;
  seen.add(obj);
  if (obj.contextInfo && typeof obj.contextInfo === "object") return obj.contextInfo;
  for (const value of Object.values(obj)) {
    const found = findContextInfo(value, depth + 1, seen);
    if (found) return found;
  }
  return null;
}

async function resolveLid(lidJid, m, sock, chat) {
  const lidDigits = jidDigits(lidJid);
  if (!lidDigits) return "";
  const lid = `${lidDigits}@lid`;
  const ctx =
    findContextInfo(m.msg) || findContextInfo(m.message) || m.contextInfo || {};

  const altRecords = [
    { lid: m.lid, phoneNumber: m.senderPn },
    { lid: m.key?.participant, participantAlt: m.key?.participantAlt },
    { lid: m.key?.remoteJid, remoteJidAlt: m.key?.remoteJidAlt },
    {
      lid: ctx.participant,
      participantAlt: ctx.participantAlt,
      phoneNumber: ctx.participantPn,
    },
    { lid: m.quoted?.lid, phoneNumber: m.quoted?.senderPn },
    { lid: m.quoted?.sender, phoneNumber: m.quoted?.senderPn },
    { lid: m.quoted?.participant, participantAlt: m.quoted?.participantAlt },
  ];
  if (chat && !String(chat).endsWith("@g.us") && jidDigits(m.lid) !== lidDigits) {
    altRecords.push({
      lid,
      phoneNumber: pnFromJid(chat) ? chat : m.key?.remoteJidAlt,
    });
  }
  for (const record of altRecords) {
    const found = pnFromRecord(record, lidDigits);
    if (found) return found;
  }

  if (chat && String(chat).endsWith("@g.us")) {
    try {
      const md = await sock.groupMetadata(chat);
      const found = pnFromCollection(md, lidDigits);
      if (found) return found;
    } catch {}
  }
  return "";
}

async function realNumber(candidates, m, sock, chat) {
  for (const candidate of candidates) {
    const pn = pnFromJid(candidate);
    if (pn) return pn;
    if (isLid(candidate)) {
      const resolved = await resolveLid(candidate, m, sock, chat);
      if (resolved) return resolved;
    }
  }
  for (const candidate of candidates) {
    if (String(candidate).includes("@")) continue;
    const resolved = await resolveLid(`${jidDigits(candidate)}@lid`, m, sock, chat);
    if (resolved) return resolved;
    if (jidDigits(candidate).length < 14) {
      const phone = validPhone(candidate);
      if (phone) return phone;
    }
  }
  return "";
}

const yesNo = (v) => (v === null || v === undefined ? "-" : v ? "Yes" : "No");
const pretty = (v) =>
  String(v)
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

function readableDate(value) {
  let date;
  if (typeof value === "number" || /^\d+$/.test(String(value).trim())) {
    let n = Number(value);
    if (n < 1e12) n *= 1000;
    date = new Date(n);
  } else date = new Date(value);
  if (isNaN(date)) return String(value);
  const when =
    date
      .toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "UTC",
      })
      .replace(",", " •") + " UTC";
  return when;
}

module.exports = {
  checkban: {
    cat: 'Tools',
    desc: 'Check WhatsApp ban status of a number',
    run: async ({ m, args, text, reply, sock, quoted }) => {
      m.send = async (t) => reply(t);
      try {
        const typed = digits(String(text || "").replace(/@\d+/g, ""));
        let number = typed.length <= 15 && validPhone(typed) ? typed : "";
        const chat = m.key?.remoteJid || m.chat || "";

        if (!number) {
          const contexts = [
            m.msg?.contextInfo,
            findContextInfo(m.msg),
            findContextInfo(m.message),
            ...Object.values(m.message || {}).map((v) => v?.contextInfo),
          ].filter(Boolean);
          const q = quoted || {};
          const mentioned = [
            ...(m.mentionedJid || []),
            ...(m.mentions || []),
            ...contexts.flatMap((ctx) => ctx.mentionedJid || []),
          ].filter(Boolean);
          const quotedCandidates = [
            q.senderPn,
            q.participantPn,
            q.phoneNumber,
            q.key?.participantAlt,
            ...contexts.flatMap((ctx) => [
              ctx.participantPn,
              ctx.participantAlt,
            ]),
            q.sender,
            q.lid,
            q.participant,
            q.jid,
            q.key?.participant,
            ...contexts.map((ctx) => ctx.participant),
          ].filter(Boolean);
          const atDigits = (String(text || "").match(/@(\d{7,15})/) || [])[1] || "";

          const candidates = mentioned.length
            ? [mentioned[0]]
            : quotedCandidates.length
              ? quotedCandidates
              : atDigits
                ? [atDigits]
                : [];

          if (!candidates.length)
            return await m.send(
              "_Reply to a user, tag a user, or send a number with country code._\n_Example: .checkban +234****5678_"
            );

          number = await realNumber(candidates, m, sock, chat);
          if (!number)
            return await m.send(
              "_I could not get the real number for that user yet. Reply to their message or tag them again, or send the number with country code._\n_Example: .checkban +234****5678_"
            );
        }

        number = `+${number}`;
        const parsed = parseIntl(number);
        if (!parsed || !parsed.isPossible())
          return await m.send(
            `_Invalid number: ${number}. Send a number with country code._\n_Example: .checkban +234****5678_`
          );

        const result = await fetchBanStatus(number);
        if (!result || (result.error && !result.status))
          return await m.send(
            `_Error checking ban status: ${result?.error || "No response from the checker."}_`
          );

        const banInfo = result.banInfo;
        const banned = result.isBanned ?? result.banned ?? !!banInfo;
        const status = result.status || (banned ? "banned" : "active");
        let country = parsed.country || "-";
        try {
          if (parsed.country)
            country = new Intl.DisplayNames(["en"], { type: "region" }).of(parsed.country);
        } catch {}

        const pick = (...values) =>
          values.find((value) => value !== undefined && value !== null && value !== "");
        const banType = pick(banInfo?.banType, result.banType);
        const officialWhatsApp = pick(
          result.isNeedOfficialWa,
          result.isOfficial,
          result.official,
          result.officialWhatsApp,
          banInfo?.isNeedOfficialWa
        );
        const violationRaw = pick(banInfo?.violationReason, result.violationReason, banInfo?.violation_type, result.violation_type, banInfo?.violationName, result.violationName, banInfo?.violationType, result.violationType);
        const violationType = violationRaw && typeof violationRaw === "object" ? pick(violationRaw.name, violationRaw.reason, violationRaw.label, violationRaw.type, violationRaw.id) : violationRaw;
        const canAppeal = pick(banInfo?.canAppeal, result.canAppeal);
        const appealStatus = pick(banInfo?.appealStatus, result.appealStatus);
        const appealCreated = pick(banInfo?.appealCreatedAt, result.appealCreatedAt);
        const bannedOn = pick(
          banInfo?.banDate,
          result.banDate,
          banInfo?.bannedAt,
          result.bannedAt
        );

        const isActive = !banned && /active/i.test(String(status));
        const rows = isActive
          ? [
              "✇ ▸ Number: +" + parsed.number,
              "✇ ▸ Country: " + (country || "-"),
              "✇ ▸ Status: Active",
              "✇ ▸ Official WhatsApp Needed: " +
                (officialWhatsApp === undefined ? "No" : yesNo(officialWhatsApp)),
            ]
          : [
              "✇ ▸ Number: +" + parsed.number,
              "✇ ▸ Country: " + (country || "-"),
              "✇ ▸ Status: " + pretty(status),
              "✇ ▸ Ban Type: " + (banType || "-"),
              "✇ ▸ Official WhatsApp Needed: " + yesNo(officialWhatsApp),
              "✇ ▸ Violation: " + (violationType || "-"),
              "✇ ▸ Can Appeal: " + yesNo(canAppeal),
              "✇ ▸ Appeal Status: " + (appealStatus || "-"),
              "✇ ▸ Appeal Created: " + (appealCreated ? readableDate(appealCreated) : "-"),
              "✇ ▸ Banned On: " + (bannedOn ? readableDate(bannedOn) : "-"),
            ];
        const body = rows.join("\n");
        const statusText = "┏ Account Status ┓\n\n" + body;
        return await m.send(statusText);
      } catch (e) {
        return await m.send(`_Error checking ban status: ${e.message}_`);
      }
    }
  },
  cban: {
    cat: 'Tools',
    desc: 'Check WhatsApp ban status of a number',
    run: async (ctx) => module.exports.checkban.run(ctx)
  }
};
