const SOURCE_URL = "https://nikkei225jp.com/data/shutai.php";

function clean(value) {
  return String(value || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
}
function parseTables(html) {
  const rows = [];
  for (const table of html.match(/<table[\s\S]*?<\/table>/gi) || []) {
    for (const row of table.match(/<tr[\s\S]*?<\/tr>/gi) || []) {
      const cells = (row.match(/<(?:th|td)[^>]*>[\s\S]*?<\/(?:th|td)>/gi) || []).map(clean);
      if (cells.length >= 2) rows.push(cells);
    }
  }
  return rows;
}
function parseMarkdownRows(text) {\n  const rows = [];\n  for (const line of String(text || "").split(/\r?\n/)) {\n    if (!line.includes("|")) continue;\n    const cells = line.split("|").map(clean).filter(Boolean);\n    if (cells.length >= 2 && cells.some(cell => /海外|個人|投資信託|信託銀行|証券自己/.test(cell))) rows.push(cells);\n  }\n  return rows;\n}\nfunction findRow(rows, label) {
  return rows.find(cells => cells.join(" ").includes(label));
}
function numeric(text) {
  const match = String(text || "").replace(/,/g, "").match(/[+-]?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}
function buildRows(rows) {
  const labels = [["海外投資家", "海外投資家"], ["個人", "個人"], ["投資信託", "投資信託"], ["事業法人", "事業法人"], ["信託銀行", "信託銀行"], ["証券自己", "証券自己"]];
  return labels.map(([label, key]) => {
    const row = findRow(rows, key);
    if (!row) return null;
    return { label, values: row.slice(1).map(numeric).filter(v => v !== null), raw: row.join(" ") };
  }).filter(Boolean);
}
export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method Not Allowed" });
  try {
    const response = await fetch(SOURCE_URL, { headers: { "User-Agent": "Mozilla/5.0 (compatible; xsora-stock/1.0)" } });
    if (!response.ok) throw new Error("source HTTP " + response.status);
    let rawRows = parseTables(await response.text());
    let rows = buildRows(rawRows);
    if (!rows.length) {
      const proxy = await fetch("https://r.jina.ai/http://nikkei225jp.com/data/shutai.php", { headers: { "User-Agent": "xsora-stock/1.0" } });
      if (proxy.ok) { rawRows = parseMarkdownRows(await proxy.text()); rows = buildRows(rawRows); }
    }
    if (!rows.length) throw new Error("未找到投资主体别表格");
    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=3600");
    return res.status(200).json({ source: SOURCE_URL, fetched_at: new Date().toISOString(), rows, raw_rows: rawRows, note: "数据来自 nikkei225jp.com 页面抓取；净买入为正，净卖出为负。" });
  } catch (error) {
    return res.status(502).json({ error: "投资主体别数据暂不可用", detail: error.message, source: SOURCE_URL });
  }
}