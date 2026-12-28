const http = require("http");
const WebSocket = require("ws");
const { GoogleGenAI } = require("@google/genai");

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const PORT = process.env.PORT || 8080;

// Server HTTP dasar agar Render tahu server aktif
const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Otak Gamini Aktif!");
});

const wss = new WebSocket.Server({ server });
let riwayatMemori = [];

wss.on("connection", (ws) => {
  console.log("Minecraft HP terhubung!");

  ws.send(JSON.stringify({
    header: {
      requestId: "sub-chat-001",
      messagePurpose: "subscribe",
      version: 1,
      messageType: "commandRequest"
    },
    body: { eventName: "PlayerMessage" }
  }));

  ws.on("message", async (data) => {
    try {
      const paket = JSON.parse(data);
      if (paket.header?.eventName === "PlayerMessage" && paket.body?.type === "chat") {
        const pengirim = paket.body.sender;
        const pesanPemain = paket.body.message;

        if (pesanPemain.startsWith("!") || pengirim === "Gamini") return;

        const keputusan = await tanyaGemini(pengirim, pesanPemain);
        kirimPerintahMinecraft(ws, `/scriptevent gamini:otak ${JSON.stringify(keputusan)}`);
      }
    } catch (err) {
      console.error("Error:", err);
    }
  });
});

async function tanyaGemini(pengirim, pesan) {
  const instruksiSistem = `
Kamu adalah Gamini, AI Player di Minecraft Bedrock yang menemani ${pengirim}.
Bicara santai, singkat seperti teman mabar (maksimal 1-2 kalimat).
Balas HANYA format JSON valid tanpa markdown:
{
  "chat": "kalimat balasanmu",
  "aksi": "pilih satu: ikut | diam"
}`;

  riwayatMemori.push(`Pemain (${pengirim}): ${pesan}`);
  if (riwayatMemori.length > 10) riwayatMemori.shift();

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: `${instruksiSistem}\n\nRiwayat obrolan:\n${riwayatMemori.join("\n")}`
  });

  const teksBersih = response.text.replace(/```json|```/g, "").trim();
  const hasil = JSON.parse(teksBersih);
  riwayatMemori.push(`Gamini: ${hasil.chat}`);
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
