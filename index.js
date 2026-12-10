require("dotenv").config();
const http = require("http");
const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SlashCommandBuilder,
  REST,
  Routes,
  PermissionFlagsBits,
  ActivityType,
  MessageFlags,
} = require("discord.js");
const { LavalinkManager, EQList } = require("lavalink-client");

/* ───────────────────────── CONFIG ───────────────────────── */
const TOKEN = process.env.DISCORD_TOKEN;
const GUILD_ID = process.env.GUILD_ID; // tuỳ chọn: đăng ký lệnh tức thì cho 1 server
const COLOR = 0x5865f2;
const OK = 0x57f287;
const ERR = 0xed4245;

if (!TOKEN) {
  console.error("Thiếu DISCORD_TOKEN");
  process.exit(1);
}

// Hỗ trợ nhiều node Lavalink (failover) qua LAVALINK_NODES, hoặc 1 node qua LAVALINK_HOST...
function loadNodes() {
  if (process.env.LAVALINK_NODES) {
    try {
      return JSON.parse(process.env.LAVALINK_NODES).map((n, i) => ({
        id: n.id || `node${i + 1}`,
        host: n.host,
        port: Number(n.port || 443),
        authorization: n.password || n.authorization || "youshallnotpass",
        secure: n.secure !== false,
        retryAmount: 100,
        retryDelay: 5000,
      }));
    } catch (e) {
      console.error("LAVALINK_NODES không phải JSON hợp lệ:", e.message);
    }
  }
  return [
    {
      id: "main",
      host: process.env.LAVALINK_HOST || "localhost",
      port: Number(process.env.LAVALINK_PORT || 2333),
      authorization: process.env.LAVALINK_PASSWORD || "youshallnotpass",
      secure: process.env.LAVALINK_SECURE === "true",
      retryAmount: 100,
      retryDelay: 5000,
    },
  ];
}

/* ───────────────────────── CLIENT ───────────────────────── */
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.lavalink = new LavalinkManager({
  nodes: loadNodes(),
  sendToShard: (guildId, payload) => client.guilds.cache.get(guildId)?.shard?.send(payload),
  autoSkip: true,
  autoSkipOnResolveError: true,
  client: { id: "pending", username: "MusicBot" }, // cập nhật khi ready
  playerOptions: {
    clientBasedPositionUpdateInterval: 150,
    defaultSearchPlatform: "ytmsearch",
    volumeDecrementer: 0.75,
    onDisconnect: { autoReconnect: true, destroyPlayer: false },
    onEmptyQueue: { destroyAfterMs: 5 * 60 * 1000 },
  },
  queueOptions: { maxPreviousTracks: 25 },
});
const lavalink = client.lavalink;

client.on("raw", (d) => lavalink.sendRawData(d));

/* ───────────────────────── HELPERS ───────────────────────── */
const fmt = (ms) => {
  if (!ms || ms < 0) return "00:00";
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
};
const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + "…" : s || "");
const embed = (desc, color = COLOR) => new EmbedBuilder().setColor(color).setDescription(desc);
const msg = (desc, color = COLOR) => ({ embeds: [embed(desc, color)] });
const errMsg = (desc) => ({ embeds: [embed(`❌ ${desc}`, ERR)], flags: MessageFlags.Ephemeral });

const SOURCE_ICON = {
  youtube: "▶️ YouTube",
  youtubemusic: "🎵 YouTube Music",
  soundcloud: "☁️ SoundCloud",
  spotify: "🟢 Spotify",
  applemusic: "🍎 Apple Music",
  deezer: "🎶 Deezer",
  bandcamp: "🎸 Bandcamp",
  twitch: "🟣 Twitch",
  vimeo: "🎬 Vimeo",
  http: "🌐 HTTP",
};

function progressBar(pos, dur, size = 15) {
  if (!dur || dur <= 0) return "🔴 LIVE";
  const p = Math.min(size - 1, Math.floor((pos / dur) * size));
  return "▬".repeat(p) + "🔘" + "▬".repeat(size - 1 - p);
}

function npEmbed(player, track) {
  const i = track.info;
  const live = i.isStream;
  const pos = player.position || 0;
  const e = new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: player.paused ? "⏸️ Đang tạm dừng" : "🎶 Đang phát" })
    .setTitle(trunc(i.title, 250))
    .setURL(i.uri || null)
    .addFields(
      { name: "Nghệ sĩ", value: trunc(i.author || "Không rõ", 100), inline: true },
      { name: "Thời lượng", value: live ? "🔴 LIVE" : fmt(i.duration), inline: true },
      { name: "Nguồn", value: SOURCE_ICON[i.sourceName] || i.sourceName || "?", inline: true },
      {
        name: "Tiến độ",
        value: live ? "🔴 LIVE" : `${progressBar(pos, i.duration)}\n\`${fmt(pos)} / ${fmt(i.duration)}\``,
      },
      { name: "Âm lượng", value: `${player.volume}%`, inline: true },
      { name: "Lặp", value: { off: "Tắt", track: "Bài hiện tại", queue: "Cả hàng đợi" }[player.repeatMode], inline: true },
      { name: "Hàng đợi", value: `${player.queue.tracks.length} bài`, inline: true }
    );
  if (i.artworkUrl) e.setThumbnail(i.artworkUrl);
  if (track.requester?.id) e.setFooter({ text: `Yêu cầu bởi ${track.requester.username || track.requester.id}` });
  return e;
}

function controls(player) {
  const b = (id, label, style = ButtonStyle.Secondary) =>
    new ButtonBuilder().setCustomId(`music:${id}`).setLabel(label).setStyle(style);
  return [
    new ActionRowBuilder().addComponents(
      b("pause", "⏯", ButtonStyle.Primary),
      b("skip", "⏭"),
      b("stop", "⏹", ButtonStyle.Danger),
      b("loop", "🔁"),
      b("shuffle", "🔀")
    ),
    new ActionRowBuilder().addComponents(b("voldown", "🔉 -10"), b("volup", "🔊 +10"), b("queue", "📜 Hàng đợi")),
  ];
}

function queueEmbed(player, page = 1) {
  const tracks = player.queue.tracks;
  const per = 10;
  const pages = Math.max(1, Math.ceil(tracks.length / per));
  page = Math.min(Math.max(1, page), pages);
  const cur = player.queue.current;
  const lines = tracks
    .slice((page - 1) * per, page * per)
    .map((t, idx) => {
      const n = (page - 1) * per + idx + 1;
      const title = trunc(t.info.title, 55).replace(/[\[\]]/g, "");
      return `\`${n}.\` ${t.info.uri ? `[${title}](${t.info.uri})` : title} • \`${fmt(t.info.duration)}\``;
    });
  const total = tracks.reduce((a, t) => a + (t.info.isStream ? 0 : t.info.duration || 0), 0);
  return new EmbedBuilder()
    .setColor(COLOR)
    .setTitle("📜 Hàng đợi")
    .setDescription(
      (cur ? `**Đang phát:** [${trunc(cur.info.title, 60).replace(/[\[\]]/g, "")}](${cur.info.uri})\n\n` : "") +
        (lines.length ? lines.join("\n") : "*Hàng đợi trống*")
    )
    .setFooter({ text: `Trang ${page}/${pages} • ${tracks.length} bài • ${fmt(total)}` });
}

function parseTime(str) {
  if (!str) return null;
  if (/^\d+$/.test(str)) return Number(str) * 1000;
  const parts = str.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n)) || parts.length > 3) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0) * 1000;
}

// Tìm bài: URL -> để Lavalink tự nhận nguồn; text -> thử YT Music, YouTube, rồi SoundCloud
async function doSearch(player, query, requester) {
  const isUrl = /^https?:\/\//i.test(query);
  const attempts = isUrl ? [{ query }] : [
    { query, source: "ytmsearch" },
    { query, source: "ytsearch" },
    { query, source: "scsearch" },
  ];
  for (const a of attempts) {
    const res = await player.search(a, requester).catch(() => null);
    if (res && ["track", "playlist", "search"].includes(res.loadType) && res.tracks?.length) return res;
  }
  return null;
}

/* ───────────────────────── COMMANDS ───────────────────────── */
const commands = [
  new SlashCommandBuilder()
    .setName("play")
    .setDescription("Phát nhạc (tên bài hoặc link YouTube, Spotify, SoundCloud, ...)")
    .addStringOption((o) => o.setName("query").setDescription("Tên bài hát hoặc link").setRequired(true).setAutocomplete(true))
    .addBooleanOption((o) => o.setName("next").setDescription("Chèn lên đầu hàng đợi")),
  new SlashCommandBuilder().setName("pause").setDescription("Tạm dừng / tiếp tục"),
  new SlashCommandBuilder().setName("resume").setDescription("Tiếp tục phát"),
  new SlashCommandBuilder().setName("skip").setDescription("Bỏ qua bài hiện tại"),
  new SlashCommandBuilder().setName("stop").setDescription("Dừng nhạc và rời kênh"),
  new SlashCommandBuilder()
    .setName("queue")
    .setDescription("Xem hàng đợi")
    .addIntegerOption((o) => o.setName("page").setDescription("Trang").setMinValue(1)),
  new SlashCommandBuilder().setName("nowplaying").setDescription("Xem bài đang phát"),
  new SlashCommandBuilder()
    .setName("volume")
    .setDescription("Chỉnh âm lượng (1-150)")
    .addIntegerOption((o) => o.setName("level").setDescription("1-150").setRequired(true).setMinValue(1).setMaxValue(150)),
  new SlashCommandBuilder()
    .setName("loop")
    .setDescription("Chế độ lặp")
    .addStringOption((o) =>
      o
        .setName("mode")
        .setDescription("Chế độ")
        .setRequired(true)
        .addChoices({ name: "Tắt", value: "off" }, { name: "Bài hiện tại", value: "track" }, { name: "Cả hàng đợi", value: "queue" })
    ),
  new SlashCommandBuilder().setName("shuffle").setDescription("Xáo trộn hàng đợi"),
  new SlashCommandBuilder()
    .setName("seek")
    .setDescription("Tua đến thời điểm (vd 1:30 hoặc 90)")
    .addStringOption((o) => o.setName("time").setDescription("mm:ss hoặc số giây").setRequired(true)),
  new SlashCommandBuilder()
    .setName("remove")
    .setDescription("Xoá bài khỏi hàng đợi")
    .addIntegerOption((o) => o.setName("position").setDescription("Vị trí").setRequired(true).setMinValue(1)),
  new SlashCommandBuilder().setName("clear").setDescription("Xoá toàn bộ hàng đợi"),
  new SlashCommandBuilder()
    .setName("filter")
    .setDescription("Hiệu ứng âm thanh")
    .addStringOption((o) =>
      o
        .setName("type")
        .setDescription("Loại hiệu ứng")
        .setRequired(true)
        .addChoices(
          { name: "Bass boost", value: "bass" },
          { name: "Nightcore", value: "nightcore" },
          { name: "8D", value: "8d" },
          { name: "Karaoke", value: "karaoke" },
          { name: "Tắt hết", value: "off" }
        )
    ),
  new SlashCommandBuilder().setName("join").setDescription("Gọi bot vào kênh thoại của bạn"),
  new SlashCommandBuilder().setName("leave").setDescription("Cho bot rời kênh thoại"),
  new SlashCommandBuilder().setName("ping").setDescription("Kiểm tra độ trễ"),
  new SlashCommandBuilder().setName("help").setDescription("Danh sách lệnh"),
].map((c) => c.toJSON());

/* ───────────────────────── SHARED ACTIONS ───────────────────────── */
const actions = {
  async pause(p) {
    if (p.paused) {
      await p.resume();
      return "▶️ Đã tiếp tục phát.";
    }
    await p.pause();
    return "⏸️ Đã tạm dừng.";
  },
  async skip(p) {
    const t = p.queue.current;
    if (p.queue.tracks.length) await p.skip();
    else await p.stopPlaying(true, false);
    return `⏭️ Đã bỏ qua **${trunc(t?.info.title, 80)}**`;
  },
  async stop(p) {
    await p.destroy("manual stop");
    return "⏹️ Đã dừng nhạc và rời kênh.";
  },
  async loop(p, mode) {
    const next = mode || { off: "track", track: "queue", queue: "off" }[p.repeatMode];
    await p.setRepeatMode(next);
    return `🔁 Chế độ lặp: **${{ off: "Tắt", track: "Bài hiện tại", queue: "Cả hàng đợi" }[next]}**`;
  },
  async shuffle(p) {
    if (p.queue.tracks.length < 2) return "Hàng đợi quá ngắn để xáo trộn.";
    await p.queue.shuffle();
    return "🔀 Đã xáo trộn hàng đợi.";
  },
  async volume(p, level) {
    const v = Math.min(150, Math.max(1, level));
    await p.setVolume(v);
    return `🔊 Âm lượng: **${v}%**`;
  },
};

/* ───────────────────────── READY ───────────────────────── */
client.once("ready", async () => {
  console.log(`Đăng nhập: ${client.user.tag}`);
  await lavalink.init({ id: client.user.id, username: client.user.username });

  const rest = new REST({ version: "10" }).setToken(TOKEN);
  try {
    if (GUILD_ID) {
      await rest.put(Routes.applicationGuildCommands(client.user.id, GUILD_ID), { body: commands });
      console.log("Đã đăng ký slash commands (guild).");
    } else {
      await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
      console.log("Đã đăng ký slash commands (global, có thể mất tới 1 giờ).");
    }
  } catch (e) {
    console.error("Lỗi đăng ký lệnh:", e);
  }

  client.user.setActivity("/play • nhạc đa nền tảng", { type: ActivityType.Listening });
});

/* ───────────────────────── LAVALINK EVENTS ───────────────────────── */
lavalink.nodeManager.on("connect", (n) => console.log(`[Lavalink] node ${n.id} đã kết nối`));
lavalink.nodeManager.on("disconnect", (n, r) => console.warn(`[Lavalink] node ${n.id} mất kết nối`, r?.code || ""));
lavalink.nodeManager.on("error", (n, e) => console.error(`[Lavalink] node ${n.id} lỗi:`, e?.message || e));

const textChannel = (player) => client.channels.cache.get(player.textChannelId);
const clearNp = (player) => {
  const m = player.get("npMsg");
  if (m) m.delete().catch(() => {});
  player.set("npMsg", null);
};

lavalink.on("trackStart", async (player, track) => {
  const ch = textChannel(player);
  if (!ch) return;
  clearNp(player);
  const m = await ch.send({ embeds: [npEmbed(player, track)], components: controls(player) }).catch(() => null);
  player.set("npMsg", m);
});

lavalink.on("trackError", (player, track, payload) => {
  const ch = textChannel(player);
  console.error("[trackError]", track?.info?.title, payload?.exception?.message);
  ch?.send(msg(`⚠️ Không phát được **${trunc(track?.info?.title, 60)}**, đang bỏ qua...`, ERR)).catch(() => {});
});

lavalink.on("trackStuck", (player, track) => {
  textChannel(player)?.send(msg(`⚠️ Bài **${trunc(track?.info?.title, 60)}** bị đứng, đang bỏ qua...`, ERR)).catch(() => {});
});

lavalink.on("queueEnd", (player) => {
  clearNp(player);
  textChannel(player)?.send(msg("✅ Đã hết hàng đợi. Dùng `/play` để thêm bài mới.")).catch(() => {});
});

lavalink.on("playerDestroy", (player) => {
  clearNp(player);
  clearTimeout(player.get("aloneTimer"));
});

// Tự rời kênh khi không còn ai nghe
client.on("voiceStateUpdate", (oldS, newS) => {
  const guild = newS.guild || oldS.guild;
  const player = lavalink.getPlayer(guild.id);
  if (!player) return;
  const ch = guild.channels.cache.get(player.voiceChannelId);
  if (!ch) return;
  clearTimeout(player.get("aloneTimer"));
  const humans = ch.members.filter((m) => !m.user.bot).size;
  if (humans === 0) {
    player.set(
      "aloneTimer",
      setTimeout(() => {
        textChannel(player)?.send(msg("👋 Không còn ai trong kênh, mình rời nhé.")).catch(() => {});
        player.destroy("alone").catch(() => {});
      }, 60_000)
    );
  }
});

/* ───────────────────────── INTERACTIONS ───────────────────────── */
client.on("interactionCreate", async (i) => {
  try {
    if (i.isAutocomplete()) return handleAutocomplete(i);
    if (i.isButton() && i.customId.startsWith("music:")) return handleButton(i);
    if (i.isChatInputCommand()) return handleCommand(i);
  } catch (e) {
    console.error("interaction error:", e);
    const payload = errMsg("Có lỗi xảy ra, thử lại sau nhé.");
    if (i.deferred || i.replied) i.followUp(payload).catch(() => {});
    else if (i.isRepliable()) i.reply(payload).catch(() => {});
  }
});

async function handleAutocomplete(i) {
  const q = i.options.getFocused();
  if (!q || q.length < 2 || /^https?:\/\//i.test(q)) return i.respond([]).catch(() => {});
  try {
    const node = lavalink.nodeManager.leastUsedNodes()[0];
    if (!node) return i.respond([]).catch(() => {});
    const res = await Promise.race([
      node.search({ query: q, source: "ytmsearch" }, i.user),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 2400)),
    ]);
    const out = (res.tracks || [])
      .filter((t) => t.info.uri && t.info.uri.length <= 100)
      .slice(0, 10)
      .map((t) => ({ name: trunc(`${t.info.title} - ${t.info.author}`, 100), value: t.info.uri }));
    await i.respond(out);
  } catch {
    i.respond([]).catch(() => {});
  }
}

// Kiểm tra người dùng & player; trả về player hoặc null (đã reply lỗi)
async function requirePlayer(i, { needPlaying = true } = {}) {
  const vc = i.member?.voice?.channel;
  if (!vc) {
    await i.reply(errMsg("Bạn cần vào một kênh thoại trước."));
    return null;
  }
  const player = lavalink.getPlayer(i.guildId);
  if (!player) {
    await i.reply(errMsg("Hiện không có nhạc nào đang phát."));
    return null;
  }
  if (player.voiceChannelId !== vc.id) {
    await i.reply(errMsg("Bạn phải ở cùng kênh thoại với bot."));
    return null;
  }
  if (needPlaying && !player.queue.current) {
    await i.reply(errMsg("Không có bài nào đang phát."));
    return null;
  }
  return player;
}

async function handleButton(i) {
  const id = i.customId.split(":")[1];
  const player = await requirePlayer(i, { needPlaying: false });
  if (!player) return;

  if (id === "queue") return i.reply({ embeds: [queueEmbed(player)], flags: MessageFlags.Ephemeral });

  let text;
  if (id === "pause") text = await actions.pause(player);
  else if (id === "skip") text = await actions.skip(player);
  else if (id === "stop") text = await actions.stop(player);
  else if (id === "loop") text = await actions.loop(player);
  else if (id === "shuffle") text = await actions.shuffle(player);
  else if (id === "voldown") text = await actions.volume(player, player.volume - 10);
  else if (id === "volup") text = await actions.volume(player, player.volume + 10);
  else return;

  await i.reply({ ...msg(`${text}\n*— ${i.user.username}*`, OK), flags: MessageFlags.Ephemeral });
  // cập nhật embed đang phát
  const cur = player.queue.current;
  if (cur && player.get("npMsg") && !["stop", "skip"].includes(id)) {
    player.get("npMsg").edit({ embeds: [npEmbed(player, cur)], components: controls(player) }).catch(() => {});
  }
}

async function handleCommand(i) {
  const name = i.commandName;
  if (!i.guild) return i.reply(errMsg("Chỉ dùng được trong server."));

  if (name === "ping") {
    return i.reply(msg(`🏓 Gateway: **${client.ws.ping}ms**`));
  }

  if (name === "help") {
    return i.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle("🎧 Lệnh của bot nhạc")
          .setDescription(
            [
              "`/play` phát nhạc (tên hoặc link YouTube, Spotify, SoundCloud, Apple Music, Bandcamp, ...)",
              "`/pause` `/resume` `/skip` `/stop`",
              "`/queue` `/nowplaying` `/remove` `/clear` `/shuffle`",
              "`/loop` `/volume` `/seek` `/filter`",
              "`/join` `/leave` `/ping`",
              "",
              "Bot có nút điều khiển ngay trên tin nhắn **Đang phát**.",
            ].join("\n")
          ),
      ],
    });
  }

  if (name === "join") {
    const vc = i.member.voice.channel;
    if (!vc) return i.reply(errMsg("Bạn cần vào một kênh thoại trước."));
    const perms = vc.permissionsFor(i.guild.members.me);
    if (!perms.has(PermissionFlagsBits.Connect) || !perms.has(PermissionFlagsBits.Speak))
      return i.reply(errMsg("Bot thiếu quyền **Kết nối / Nói** trong kênh này."));
    let player = lavalink.getPlayer(i.guildId);
    if (!player)
      player = lavalink.createPlayer({ guildId: i.guildId, voiceChannelId: vc.id, textChannelId: i.channelId, selfDeaf: true, volume: 100 });
    if (!player.connected) await player.connect();
    return i.reply(msg(`✅ Đã vào <#${vc.id}>`, OK));
  }

  if (name === "play") {
    const vc = i.member.voice.channel;
    if (!vc) return i.reply(errMsg("Bạn cần vào một kênh thoại trước."));
    const perms = vc.permissionsFor(i.guild.members.me);
    if (!perms.has(PermissionFlagsBits.Connect) || !perms.has(PermissionFlagsBits.Speak))
      return i.reply(errMsg("Bot thiếu quyền **Kết nối / Nói** trong kênh này."));
    if (!lavalink.useable) return i.reply(errMsg("Chưa kết nối được máy chủ nhạc (Lavalink). Thử lại sau ít phút."));

    let player = lavalink.getPlayer(i.guildId);
    if (player && player.voiceChannelId !== vc.id) return i.reply(errMsg("Bot đang phát ở kênh thoại khác."));

    await i.deferReply();
    if (!player)
      player = lavalink.createPlayer({ guildId: i.guildId, voiceChannelId: vc.id, textChannelId: i.channelId, selfDeaf: true, volume: 100 });
    if (!player.connected) await player.connect();
    player.textChannelId = i.channelId;

    const query = i.options.getString("query", true).trim();
    const playNext = i.options.getBoolean("next") || false;
    const res = await doSearch(player, query, i.user);
    if (!res) {
      if (!player.queue.current && !player.queue.tracks.length) await player.destroy("no results");
      return i.editReply({ embeds: [embed("❌ Không tìm thấy kết quả (hoặc nguồn đang chặn). Thử tên bài khác hoặc link SoundCloud.", ERR)] });
    }

    let reply;
    if (res.loadType === "playlist") {
      if (playNext && player.queue.current) player.queue.splice(0, 0, res.tracks);
      else player.queue.add(res.tracks);
      const total = res.tracks.reduce((a, t) => a + (t.info.isStream ? 0 : t.info.duration || 0), 0);
      reply = new EmbedBuilder()
        .setColor(OK)
        .setTitle("📃 Đã thêm playlist")
        .setDescription(`**${trunc(res.playlist?.title || "Playlist", 100)}**\n${res.tracks.length} bài • ${fmt(total)}`);
    } else {
      const track = res.tracks[0];
      if (playNext && player.queue.current) player.queue.splice(0, 0, track);
      else player.queue.add(track);
      reply = new EmbedBuilder()
        .setColor(OK)
        .setTitle(player.queue.current ? "➕ Đã thêm vào hàng đợi" : "🎵 Chuẩn bị phát")
        .setDescription(`[${trunc(track.info.title, 100).replace(/[\[\]]/g, "")}](${track.info.uri})\n${track.info.author} • \`${track.info.isStream ? "LIVE" : fmt(track.info.duration)}\``);
      if (track.info.artworkUrl) reply.setThumbnail(track.info.artworkUrl);
    }
    await i.editReply({ embeds: [reply] });
    if (!player.playing && !player.paused) await player.play();
    return;
  }

  if (name === "queue") {
    const player = await requirePlayer(i, { needPlaying: false });
    if (!player) return;
    return i.reply({ embeds: [queueEmbed(player, i.options.getInteger("page") || 1)] });
  }

  if (name === "nowplaying") {
    const player = await requirePlayer(i);
    if (!player) return;
    return i.reply({ embeds: [npEmbed(player, player.queue.current)] });
  }

  if (name === "leave") {
    const player = await requirePlayer(i, { needPlaying: false });
    if (!player) return;
    await player.destroy("leave command");
    return i.reply(msg("👋 Đã rời kênh thoại."));
  }

  // Các lệnh còn lại cần player đang phát
  const player = await requirePlayer(i);
  if (!player) return;

  switch (name) {
    case "pause":
      if (player.paused) return i.reply(errMsg("Nhạc đang tạm dừng rồi."));
      return i.reply(msg(await actions.pause(player), OK));
    case "resume":
      if (!player.paused) return i.reply(errMsg("Nhạc đang phát rồi."));
      return i.reply(msg(await actions.pause(player), OK));
    case "skip":
      return i.reply(msg(await actions.skip(player), OK));
    case "stop":
      return i.reply(msg(await actions.stop(player), OK));
    case "loop":
      return i.reply(msg(await actions.loop(player, i.options.getString("mode")), OK));
    case "shuffle":
      return i.reply(msg(await actions.shuffle(player), OK));
    case "volume":
      return i.reply(msg(await actions.volume(player, i.options.getInteger("level")), OK));
    case "seek": {
      const cur = player.queue.current;
      if (cur.info.isStream || !cur.info.isSeekable) return i.reply(errMsg("Bài này không tua được."));
      const ms = parseTime(i.options.getString("time"));
      if (ms === null || ms < 0 || ms >= cur.info.duration) return i.reply(errMsg("Thời gian không hợp lệ (vd `1:30` hoặc `90`)."));
      await player.seek(ms);
      return i.reply(msg(`⏩ Đã tua tới **${fmt(ms)}**`, OK));
    }
    case "remove": {
      const pos = i.options.getInteger("position");
      if (pos > player.queue.tracks.length) return i.reply(errMsg("Vị trí không tồn tại trong hàng đợi."));
      const removed = player.queue.tracks[pos - 1];
      await player.queue.remove(pos - 1);
      return i.reply(msg(`🗑️ Đã xoá **${trunc(removed.info.title, 80)}**`, OK));
    }
    case "clear": {
      const n = player.queue.tracks.length;
      if (!n) return i.reply(errMsg("Hàng đợi đang trống."));
      player.queue.splice(0, n);
      return i.reply(msg(`🧹 Đã xoá **${n}** bài khỏi hàng đợi.`, OK));
    }
    case "filter": {
      const t = i.options.getString("type");
      const fm = player.filterManager;
      if (t === "off") {
        await fm.resetFilters();
        await fm.clearEQ();
        return i.reply(msg("🎚️ Đã tắt toàn bộ hiệu ứng.", OK));
      }
      if (t === "bass") await fm.setEQ(EQList.BassboostMedium);
      if (t === "nightcore") await fm.toggleNightcore();
      if (t === "8d") await fm.toggleRotation();
      if (t === "karaoke") await fm.toggleKaraoke();
      return i.reply(msg(`🎚️ Đã áp dụng / chuyển trạng thái hiệu ứng **${t}**.`, OK));
    }
  }
}

/* ───────────────────────── KEEP-ALIVE SERVER (Render) ───────────────────────── */
const PORT = process.env.PORT || 3000;
http
  .createServer((_, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("Music bot is running");
  })
  .listen(PORT, () => console.log(`HTTP keep-alive trên cổng ${PORT}`));

// Gói Render free sẽ ngủ sau 15 phút không có request → tự ping chính mình
if (process.env.RENDER_EXTERNAL_URL) {
  setInterval(() => fetch(process.env.RENDER_EXTERNAL_URL).catch(() => {}), 10 * 60 * 1000);
}

process.on("unhandledRejection", (e) => console.error("unhandledRejection:", e));
process.on("uncaughtException", (e) => console.error("uncaughtException:", e));

client.login(TOKEN);
