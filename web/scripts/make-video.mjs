// Builds the demo film from real stills of the live app and real onchain records.
//   node scripts/make-video.mjs
// Output: .shots/cards/convoy-demo.mp4 (1440x900, 25fps, H.264, captions burned in).
import { execFileSync } from "node:child_process";
import { writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(here, "..");
const shots = path.join(web, ".shots");
const out = path.join(shots, "cards");
mkdirSync(out, { recursive: true });

const W = 1440;
const H = 900;
const FPS = 25;
const XF = 0.5; // crossfade seconds

const stills = [
  { file: path.join(out, "title.png"), secs: 4.5 },
  { file: path.join(shots, "prod", "home-desktop.png"), secs: 8.5, pan: true },
  { file: path.join(shots, "prod", "buy-panel.png"), secs: 4.5 },
  { file: path.join(shots, "video", "03-confirmed.png"), secs: 5 },
  { file: path.join(out, "buy-event.png"), secs: 5 },
  { file: path.join(shots, "prod", "receipt.png"), secs: 6.5, fit: true },
  { file: path.join(out, "follow-event.png"), secs: 6 },
  { file: path.join(shots, "prod", "agent.png"), secs: 7, pan: true },
  { file: path.join(out, "end.png"), secs: 6 },
];

for (const s of stills) if (!existsSync(s.file)) throw new Error(`missing still: ${s.file}`);

const args = ["-y"];
for (const s of stills) args.push("-loop", "1", "-t", String(s.secs), "-i", s.file);

const filters = [];
stills.forEach((s, i) => {
  if (s.pan) {
    filters.push(
      `[${i}:v]scale=${W}:-2,crop=${W}:${H}:0:'min(ih-${H},(t/${s.secs})*(ih-${H}))',fps=${FPS},setsar=1[v${i}]`,
    );
  } else if (s.fit) {
    // Keep the whole still (no crop) and letterbox it on the paper colour.
    filters.push(
      `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0xf6f3ea,fps=${FPS},setsar=1[v${i}]`,
    );
  } else {
    filters.push(
      `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS},setsar=1[v${i}]`,
    );
  }
});

// Chain crossfades and remember where each segment becomes visible.
let offset = 0;
const windows = [];
let last = "v0";
windows.push({ start: 0, i: 0 });
for (let i = 1; i < stills.length; i++) {
  offset += stills[i - 1].secs - XF;
  const next = `x${i}`;
  filters.push(`[${last}][v${i}]xfade=transition=fade:duration=${XF}:offset=${offset.toFixed(3)}[${next}]`);
  windows.push({ start: offset, i });
  last = next;
}
const total = windows.reduce((sum, w, idx) => sum + stills[idx].secs, 0) - XF * (stills.length - 1);

const captionFor = (i) => {
  switch (i) {
    case 0: return "Tokenized stocks are live on Base. Almost everything built on them is a dashboard.";
    case 1: return "Convoy is an agent with its own wallet. The board ranks the crowd by distinct wallets.";
    case 2: return "You buy for yourself: one approve, one swap, USDC to stock in your own wallet.";
    case 3: return "The buy only counts after the app re-reads the chain: your wallet sent the USDC and received the stock.";
    case 4: return "Your swap emits StockBought on Base mainnet. The record is public and permanent.";
    case 5: return "Within the same UTC day, the agent reads that signal and spends its own money on the same stock.";
    case 6: return "Its reasoning is written into the swap memo. This is the agent's transaction, from its own wallet.";
    case 7: return "Your receipt says you moved the agent, and only when that is true onchain. Every decision is logged.";
    case 8: return "convoy-amber.vercel.app  ·  Base mainnet  ·  non-US only, not investment advice";
    default: return "";
  }
};

const assTime = (sec) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.round((sec - Math.floor(sec)) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
};

const ass = `[Script Info]
ScriptType: v4.00+
PlayResX: 1440
PlayResY: 900
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Georgia,32,&H00F6F3EA,&H000000FF,&H0015150F,&H0015150F,0,0,0,0,100,100,0,0,4,0,0,2,90,90,56,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${windows
  .map((w, idx) => {
    const end = idx === windows.length - 1 ? total : windows[idx + 1].start + 0.1;
    return `Dialogue: 0,${assTime(w.start + 0.2)},${assTime(Math.max(w.start + 1, end))},Cap,,0,0,0,,${captionFor(w.i)}`;
  })
  .join("\n")}
`;
const assFile = path.join(out, "captions.ass");
writeFileSync(assFile, ass, "utf8");

filters.push(`[${last}]ass=${assFile.replace(/\\/g, "/").replace(":", "\\\\:")},fade=t=in:st=0:d=0.4,fade=t=out:st=${(total - 0.7).toFixed(2)}:d=0.7,format=yuv420p[vout]`);

const final = path.join(out, "convoy-demo.mp4");
args.push(
  "-filter_complex", filters.join(";"),
  "-map", "[vout]",
  "-t", String(total),
  "-r", String(FPS),
  "-c:v", "libx264",
  "-preset", "veryfast",
  "-crf", "21",
  "-pix_fmt", "yuv420p",
  "-movflags", "+faststart",
  final,
);

execFileSync("ffmpeg", args, { stdio: "inherit", cwd: web });
console.log("video", final, `duration ${total.toFixed(1)}s`);

