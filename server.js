const http = require("http");
const WebSocket = require("ws");
const { GoogleGenAI } = require("@google/genai");

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const PORT = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Otak Gamini Aktif!");
});

const wss = new WebSocket.Server({ server });
let riwayatObrolan = [];
let memoriDunia = { ringkasan: "Baru bertemu", markas: null, catatan_progres: [] };

wss.on("connection", (ws) => {
  console.log("Minecraft HP terhubung!");

  // Subscribe ke event pesan di chat
  ws.send(JSON.stringify({
    header: {
      requestId: "sub-chat-001",
      messagePurpose: "subscribe",
      version: 1,
      messageType: "commandRequest"
    },
    body: { eventName: "PlayerMessage" }
  }));

  // Minta data ingatan permanen yang tersimpan di world Minecraft HP
  setTimeout(() => {
    kirimPerintahMinecraft(ws, "/scriptevent gamini:minta_memori ok");
  }, 1500);

  ws.on("message", async (data) => {
    try {
      const paket = JSON.parse(data);
      if (paket.header?.eventName !== "PlayerMessage") return;

      const pengirim = paket.body?.sender || "";
      const pesan = paket.body?.message || "";

      // 1. Tangkap data sinkronisasi memori permanen dari world HP
      if (pesan.includes("[SYNC_MEMORI]")) {
        const jsonTeks = pesan.split("[SYNC_MEMORI]")[1].trim();
        memoriDunia = JSON.parse(jsonTeks);
        console.log("Memori dunia berhasil dimuat:", memoriDunia);
        return;
      }

      // 2. Tangkap laporan sensor kejadian (misal: Gamini diserang/sekarat)
      if (pesan.includes("[EVENT_GAMINI]")) {
        const kejadian = pesan.split("[EVENT_GAMINI]")[1].trim();
        const keputusan = await tanyaGemini("SISTEM_SENSOR", `Kejadian darurat pada dirimu: ${kejadian}`);
        kirimPerintahMinecraft(ws, `/scriptevent gamini:otak ${JSON.stringify(keputusan)}`);
        return;
      }

      // 3. Tangkap obrolan normal dari pemain
      if (paket.body?.type === "chat") {
        if (pesan.startsWith("!") || pengirim === "Gamini" || pesan.startsWith("§")) return;

        const keputusan = await tanyaGemini(pengirim, pesan);
        kirimPerintahMinecraft(ws, `/scriptevent gamini:otak ${JSON.stringify(keputusan)}`);
      }
    } catch (err) {
      console.error("Error memproses pesan:", err);
    }
  });
});

async function tanyaGemini(pengirim, pesan) {
  const instruksiSistem = `
Kamu adalah Gamini, AI Player di Minecraft Bedrock yang menemani pemain.
Bicara santai, akrab, singkat seperti teman mabar (maksimal 1-2 kalimat).

INGATAN JANGKA PANJANG DARI WORLD:
- Ringkasan terakhir: ${memoriDunia.ringkasan}
- Koordinat markas: ${memoriDunia.markas || "Belum tahu"}
- Riwayat progres: ${memoriDunia.catatan_progres.join("; ") || "Belum ada"}

ATURAN BALASAN:
Kamu HARUS membalas HANYA dalam format JSON valid tanpa markdown dengan struktur:
{
  "chat": "kalimat balasanmu",
  "aksi": "pilih satu: ikut | diam",
  "simpan_ingatan": "jika ada kejadian penting, janji, atau progres baru yang harus diingat selamanya, tulis ringkasan singkatnya di sini (maks 10 kata). Jika hanya obrolan biasa, isi string kosong ''"
}`;

  riwayatObrolan.push(`${pengirim}: ${pesan}`);
  if (riwayatObrolan.length > 10) riwayatObrolan.shift();

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: `${instruksiSistem}\n\nObrolan terbaru:\n${riwayatObrolan.join("\n")}`
  });

  const teksBersih = response.text.replace(/```json|```/g, "").trim();
  const hasil = JSON.parse(teksBersih);

  if (hasil.simpan_ingatan && hasil.simpan_ingatan.trim() !== "") {
    memoriDunia.ringkasan = hasil.simpan_ingatan;
    memoriDunia.catatan_progres.push(hasil.simpan_ingatan);
  }

  riwayatObrolan.push(`Gamini: ${hasil.chat}`);
  return hasil;
}

function kirimPerintahMinecraft(ws, command) {
  ws.send(JSON.stringify({
    header: {
      requestId: `cmd-${Date.now()}`,
      messagePurpose: "commandRequest",
      version: 1,
      messageType: "commandRequest"
    },
    body: {
      origin: { type: "player" },
      commandLine: command,
      version: 1
    }
  }));
}

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server berjalan di port ${PORT}`);
});
