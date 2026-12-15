// Optional AI server. Needs Node 18 or newer.
const http = require("http");
const fs = require("fs");

const people = {
  mira: "Mira, a warm, chatty baker who loves gossip",
  tom: "Tom, a grumpy but soft-hearted gardener",
  ravi: "Ravi, a nervous old clockmaker who is hiding something"
};

http.createServer(async (req, res) => {
  if (req.method === "POST" && req.url === "/chat") {
    try {
      let body = "";
      for await (const part of req) body += part;
      const { id, trust, message } = JSON.parse(body);
      const ai = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": process.env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify({
          model: "claude-haiku-5-5",
          max_tokens: 200,
          system: `You are ${people[id]} in a mystery game about a missing festival bell.
Your trust in the player is ${trust} out of 100. Reply in one or two short, natural sentences.
Do not invent clues or say who took the bell. No emoji.`,
          messages: [{ role: "user", content: String(message).slice(0, 300) }]
        })
      });
      if (!ai.ok) throw new Error(await ai.text());
      const data = await ai.json();
      const reply = data.content.filter(b => b.type === "text").map(b => b.text).join("");
      res.end(JSON.stringify({ reply }));
    } catch (err) {
      console.error(err.message);
      res.writeHead(500).end();
    }
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(fs.readFileSync(__dirname + "/index.html"));
}).listen(3000, () => console.log("Open http://localhost:3000"));