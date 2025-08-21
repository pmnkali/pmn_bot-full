import 'dotenv/config';
import { Telegraf, Markup } from 'telegraf';
import OpenAI from 'openai';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ====== ENV ======
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const OPENAI_KEY = process.env.OPENAI_API_KEY;
const MODEL = process.env.OPENAI_MODEL || 'gpt-4.1-mini';

const PERSONALITY = process.env.PERSONALITY || 'تو یک دستیار فارسی‌زبان هستی؛ کوتاه، شفاف و مودب جواب بده.';
const MAX_HISTORY = Number(process.env.MAX_HISTORY || 8);
const ADMIN_ID = process.env.ADMIN_USER_ID ? Number(process.env.ADMIN_USER_ID) : null;
const ALLOW_GROUPS = (process.env.ALLOW_GROUPS || 'true').toLowerCase() === 'true';
const OPENAI_VOICE = process.env.OPENAI_VOICE || 'alloy';
const COVER_IMAGE_URL = process.env.COVER_IMAGE_URL || 'https://i.imgur.com/3ZQ3ZQy.jpeg';

if (!BOT_TOKEN || !OPENAI_KEY) {
  console.error('❌ TELEGRAM_BOT_TOKEN یا OPENAI_API_KEY ست نشده.');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);
const openai = new OpenAI({ apiKey: OPENAI_KEY });

// ====== حافظه سبک ======
/** Map<chatId, Array<{role:'user'|'assistant'|'system', content:string}>> */
const memory = new Map();

function getContext(chatId) {
  const base = [{ role: 'system', content: PERSONALITY }];
  const hist = memory.get(chatId) || [];
  const trimmed = hist.slice(-MAX_HISTORY);
  return [...base, ...trimmed];
}
function pushMessage(chatId, role, content) {
  const hist = memory.get(chatId) || [];
  hist.push({ role, content });
  memory.set(chatId, hist);
}
const isAdmin = (ctx) => ADMIN_ID && ctx.from?.id === ADMIN_ID;
const inGroup = (ctx) => ['group', 'supergroup'].includes(ctx.chat?.type);

// دانلود فایل تلگرام به مسیر موقت
async function downloadTelegramFile(ctx, fileId, filename) {
  const link = await ctx.telegram.getFileLink(fileId);
  const res = await fetch(link.href);
  const arrayBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  const tmpPath = path.join(__dirname, 'tmp', filename);
  fs.mkdirSync(path.dirname(tmpPath), { recursive: true });
  fs.writeFileSync(tmpPath, buf);
  return tmpPath;
}

// ====== منو ======
function mainMenu() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🧠 چت جدید', 'm:new')],
    [Markup.button.callback('🎨 ساخت تصویر', 'm:image'),
     Markup.button.callback('🔊 متن → صدا', 'm:say')],
    [Markup.button.callback('🎤 ویس → متن', 'm:stt')],
    [Markup.button.callback('🧹 ریست حافظه', 'm:reset')],
    [Markup.button.callback('⚙️ تنظیمات', 'm:settings')],
    [Markup.button.url('📣 کانال/سایت', 'https://example.com')]
  ]);
}

function settingsMenu() {
  const isGroupAllowed = (process.env.ALLOW_GROUPS || 'true').toLowerCase() === 'true';
  return Markup.inlineKeyboard([
    [Markup.button.callback('🗣️ لحن: دوستانه', 's:tone')],
    [Markup.button.callback(`👥 گروه‌ها: ${isGroupAllowed ? 'فعال' : 'غیرفعال'}`, 's:groups')],
    [Markup.button.callback('⬅️ برگشت', 's:back')]
  ]);
}

// ====== دستورات و منو ======
bot.command(['menu', 'start'], async (ctx) => {
  const caption = `سلام! 👋
منوی سریع دستیار:
- چت جدید
- ساخت تصویر
- تبدیل متن/ویس
- تنظیمات و ریست حافظه`;

  try {
    await ctx.replyWithPhoto(
      { url: COVER_IMAGE_URL },
      { caption, ...mainMenu() }
    );
  } catch {
    await ctx.reply(caption, mainMenu());
  }
});

bot.command('help', async (ctx) => {
  await ctx.reply(
`راهنما:
• پیام متنی بفرست → جواب می‌دم
• /image [شرح] → تصویر می‌سازم
• ویس بفرست → متن می‌کنم و پاسخ می‌دم
• /say [متن] → متن رو به صدا تبدیل می‌کنم
• /reset → حافظه گفتگو پاک می‌شه
• /keys → کیبورد ثابت را نشان می‌دهم
• /about → درباره بات

ادمین:
• /reset | محدودسازی گروه: ALLOW_GROUPS=false`
  );
});

bot.command('about', async (ctx) => {
  await ctx.reply('تلگرام‌بات متصل به OpenAI. نسخه فول آپشن 🤖✨');
});

bot.command('reset', async (ctx) => {
  memory.delete(ctx.chat.id);
  await ctx.reply('حافظه گفتگو پاک شد ✅');
});

bot.command('keys', async (ctx) => {
  await ctx.reply(
    'کیبورد فعال شد. /hide برای مخفی‌کردن',
    Markup.keyboard([
      ['🧠 چت جدید', '🎨 ساخت تصویر'],
      ['🔊 TTS', '🎤 STT'],
      ['🧹 ریست', '⚙️ تنظیمات']
    ]).resize().oneTime(false)
  );
});
bot.command('hide', async (ctx) => {
  await ctx.reply('کیبورد مخفی شد.', Markup.removeKeyboard());
});
bot.hears('🧠 چت جدید', (ctx) => memory.delete(ctx.chat.id) || ctx.reply('چت تازه شروع شد!'));
bot.hears('🎨 ساخت تصویر', (ctx) => ctx.reply('یک پرامپت تصویر بفرست یا از /image استفاده کن.'));
bot.hears('🔊 TTS', (ctx) => ctx.reply('مثال: /say امروز هوا چطوره؟'));
bot.hears('🎤 STT', (ctx) => ctx.reply('یک ویس بفرست تا متنش کنم.'));
bot.hears('🧹 ریست', (ctx) => memory.delete(ctx.chat.id) || ctx.reply('حافظه پاک شد.'));
bot.hears('⚙️ تنظیمات', (ctx) => ctx.reply('پنل تنظیمات:', settingsMenu()));

// کلیک روی دکمه‌های اینلاین
bot.action('m:new', async (ctx) => {
  await ctx.answerCbQuery();
  memory.delete(ctx.chat.id);
  try {
    await ctx.editMessageCaption?.('✅ یک چت تازه شروع شد.', mainMenu());
  } catch {}
  await ctx.reply('بگو شروع کنیم…');
});
bot.action('m:image', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply('🎨 چی بسازم؟ مثال: "گربه فضانورد کارتونی"');
});
bot.action('m:say', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply('🔊 چی رو برات به صدا تبدیل کنم؟ مثال: `/say صبح بخیر!`');
});
bot.action('m:stt', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply('🎤 یه ویس بفرست، متنش می‌کنم!');
});
bot.action('m:reset', async (ctx) => {
  await ctx.answerCbQuery('حافظه پاک شد');
  memory.delete(ctx.chat.id);
  try {
    await ctx.editMessageCaption?.('🧹 حافظه پاک شد.', mainMenu());
  } catch {}
});
bot.action('m:settings', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply('⚙️ تنظیمات:', settingsMenu());
});
bot.action('s:tone', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply('برای تغییر لحن، مقدار PERSONALITY را در Secrets عوض کن؛ اگر خواستی برات preset بگذارم.');
});
bot.action('s:groups', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply('برای فعال/غیرفعال‌کردن گروه‌ها، ALLOW_GROUPS را true/false کن و بات را ری‌استارت کن.');
});
bot.action('s:back', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply('منوی اصلی:', mainMenu());
});

// ====== قابلیت‌ها ======
// ساخت تصویر از متن
bot.command('image', async (ctx) => {
  const prompt = ctx.message.text.replace(/^\/image(@\w+)?\s*/i, '').trim();
  if (!prompt) return ctx.reply('مثال: /image گربه فضانورد کارتونی');
  await ctx.sendChatAction('upload_photo');
  try {
    const img = await openai.images.generate({
      model: 'gpt-image-1',
      prompt,
      size: '1024x1024'
    });
    const b64 = img.data[0].b64_json;
    const buf = Buffer.from(b64, 'base64');
    const filePath = path.join(__dirname, 'tmp', `img_${Date.now()}.png`);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, buf);
    await ctx.replyWithPhoto({ source: filePath }, { caption: `✅ ساخته شد: ${prompt}` });
    fs.unlink(filePath, () => {});
  } catch (e) {
    console.error(e);
    await ctx.reply('نشد تصویر بسازم 😔 بعداً دوباره تلاش کن.');
  }
});

// متن → صدا
bot.command('say', async (ctx) => {
  const text = ctx.message.text.replace(/^\/say(@\w+)?\s*/i, '').trim();
  if (!text) return ctx.reply('مثال: /say امروز هوا چطوره؟');
  await ctx.sendChatAction('record_voice');
  try {
    const speech = await openai.audio.speech.create({
      model: 'gpt-4o-mini-tts',
      voice: OPENAI_VOICE,
      input: text,
      format: 'mp3'
    });
    const mp3 = Buffer.from(await speech.arrayBuffer());
    const filePath = path.join(__dirname, 'tmp', `tts_${Date.now()}.mp3`);
    fs.writeFileSync(filePath, mp3);
    await ctx.replyWithAudio({ source: filePath }, { title: 'TTS', performer: 'Bot' });
    fs.unlink(filePath, () => {});
  } catch (e) {
    console.error(e);
    await ctx.reply('تبدیل متن به صدا ناموفق بود 😔');
  }
});

// ویس → متن + پاسخ
bot.on('voice', async (ctx) => {
  try {
    await ctx.sendChatAction('typing');
    const fileId = ctx.message.voice.file_id;
    const oggPath = await downloadTelegramFile(ctx, fileId, `voice_${Date.now()}.oga`);

    // STT
    const transcription = await openai.audio.transcriptions.create({
      file: fs.createReadStream(oggPath),
      model: 'whisper-1',
    });
    const userText = transcription.text?.trim() || '(متوجه صدا نشدم)';

    // پاسخ متنی با حافظه
    const context = getContext(ctx.chat.id);
    const resp = await openai.responses.create({
      model: MODEL,
      input: [...context, { role: 'user', content: userText }],
    });
    const aiText = resp.output_text?.trim() || 'نتونستم جواب بسازم!';

    pushMessage(ctx.chat.id, 'user', userText);
    pushMessage(ctx.chat.id, 'assistant', aiText);

    await ctx.reply(`🎙️ شما گفتید: ${userText}\n\n🤖 ${aiText}`);
    fs.unlink(oggPath, () => {});
  } catch (e) {
    console.error(e);
    await ctx.reply('پردازش ویس به مشکل خورد 😔');
  }
});

// متن عادی
bot.on('text', async (ctx) => {
  if (inGroup(ctx) && !ALLOW_GROUPS) return;

  const userText = ctx.message.text?.trim();
  if (!userText) return;
  if (/^\/(start|menu|help|image|say|reset|keys|hide)/i.test(userText)) return;

  await ctx.sendChatAction('typing');

  try {
    const context = getContext(ctx.chat.id);
    const resp = await openai.responses.create({
      model: MODEL,
      input: [...context, { role: 'user', content: userText }],
    });
    const aiText = resp.output_text?.trim() || 'نتونستم جواب بسازم!';

    pushMessage(ctx.chat.id, 'user', userText);
    pushMessage(ctx.chat.id, 'assistant', aiText);

    await ctx.reply(aiText, { reply_to_message_id: ctx.message.message_id });
  } catch (err) {
    console.error(err);
    await ctx.reply('اوه! مشکلی پیش اومد 😔');
  }
});

// ====== مدیریت گروه ساده ======
const BAD_WORDS = ['spam-1', 'spam-2'];
bot.on('new_chat_members', async (ctx) => {
  if (!inGroup(ctx)) return;
  await ctx.reply(`👋 خوش اومدین ${ctx.message.new_chat_members.map(m=>m.first_name).join(', ')}!`);
});
bot.on('message', async (ctx, next) => {
  if (inGroup(ctx) && ctx.message.text) {
    const lower = ctx.message.text.toLowerCase();
    if (BAD_WORDS.some(w => lower.includes(w))) {
      try {
        await ctx.deleteMessage();
        if (isAdmin(ctx)) await ctx.reply('🚯 پیام اسپم حذف شد.');
      } catch {}
      return;
    }
  }
  return next();
});

// ====== اجرا ======
bot.launch().then(() => {
  console.log('🚀 Full-option bot + menu is running...');
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
