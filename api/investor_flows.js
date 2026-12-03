const SOURCE_URL = "https://nikkei225jp.com/data/shutai.php";

function clean(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function parseTables(html) {
  const rows = [];
  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) || [];
  for (const table of tableMatches) {
    const rowMatches = table.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    for (const row of rowMatches) {
      const cells = (row.match(/<(?:th|td)[^>]*>[\s\S]*?<\/(?:th|td)>/gi) || []).map(clean);
      if (cells.length >= 2 && cells.some(Boolean)) rows.push(cells);
    }
  }
  return rows;
}

function findRow(rows, patterns) {
  return rows.find(cells => patterns.some(pattern => cells.join(" ").includes(pattern)));
}

function numeric(text) {
  const match = String(text || "").replace(/,/g, "").match(/[+-]?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function parseMarkdownRows(text) {\n  const rows = [];\n  for (const line of String(text || "").split(/\\r?\\n/)) {\n    if (!line.includes("|")) continue;\n    const cells = line.split("|").map(clean).filter(Boolean);\n    if (cells.length >= 2 && cells.some(cell => /海外|個人|投資信託|信託銀行|証券自己/.test(cell))) rows.push(cells);\n  }\n  return rows;\n}\n\nfunction buildRows(rows) {
  const labels = ["海外投資家", "個人", "投資信託", "事業法人", "信託銀行", "証券自己", "信用取引"];
  return labels.map(label => {
    const row = findRow(rows, [label]);
    if (!row) return null;
    const text = row.join(" ");
    const values = row.slice(1).map(numeric).filter(v => v !== null);
    return { label, values, raw: text };
  }).filter(Boolean);
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method Not Allowed" });
  try {
    const response = await fetch(SOURCE_URL, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; xsora-stock/1.0)" }
    });
    if (!response.ok) throw new Error("source HTTP " + response.status);
    const html = await response.text();
    const rows = buildRows(parseTables(html));
    if (!rows.length) throw new Error("未找到投资主体别表格");
    res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=3600");
    return res.status(200).json({
      source: SOURCE_URL,
      fetched_at: new Date().toISOString(),
      rows,
      note: "数据来自 nikkei225jp.com 页面抓取；净买入为正，净卖出为负。"
    });
  } catch (error) {
    return res.status(502).json({ error: "投资主体别数据暂不可用", detail: error.message, source: SOURCE_URL });
  }
}