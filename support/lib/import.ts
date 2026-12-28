import type { Entry, Step } from "./types";

const terms = (value: string) => [
  ...new Set(
    value
      .split(/[,;|]/)
      .map((t) => t.trim())
      .filter(Boolean),
  ),
];
const shortTitle = (line: string) =>
  line.split(/[.!?]/)[0].split(/\s+/).slice(0, 8).join(" ").slice(0, 120);
const firstLine = /^#{1,3}\s+|^(?:issue|title|sop)\s*:\s*|^\d+\.\d+\.?\s+(?=[a-z])/i;

/** Conservative preview splitter: explicit headings are boundaries, never a bare step number. */
export function splitText(input: string, sourceName = "Pasted text"): Entry[] {
  const text = input
    .replace(/\r/g, "")
    .replace(/^\s*UNITREE\s*$/gim, "")
    .trim();
  if (!text) throw Error("No readable text found. Use a text-based file or paste a sample guide.");
  if (text.length > 350000)
    throw Error("This preview accepts up to 350,000 text characters. Import a smaller section.");
  const groups: string[][] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (!groups.length || firstLine.test(line) || /^(-{3,}|={3,})$/.test(line)) groups.push([]);
    if (!/^(-{3,}|={3,})$/.test(line)) groups.at(-1)!.push(line);
  }
  const sections = groups.filter((g) => g.length);
  if (sections.length > 50) throw Error("Import up to 50 sections per batch.");
  return sections.map(([first, ...lines], index) => {
    const source = [first, ...lines].join("\n");
    if (source.length > 100000)
      throw Error("One section exceeds 100,000 characters. Separate sections with # headings.");
    const meta: Record<string, string> = {};
    const steps: Step[] = [],
      body: string[] = [];
    for (const line of lines) {
      const pair = line.match(
        /^(products?|models?|keywords?|code[s]?|summary|warning|mode|error code[s]?|check|section)\s*:\s*(.+)/i,
      );
      if (pair) {
        const key = pair[1]
          .toLowerCase()
          .replace(/^error /, "")
          .replace(/s$/, "");
        if (key === "check" && steps.length) steps[steps.length - 1].check = pair[2];
        else meta[key] = pair[2];
        continue;
      }
      const numbered = line.match(/^(?:(?:step\s*)?\d+[.):-]|\d+\.\d+\.\d+\.?|[-*•])\s+(.+)/i);
      if (numbered) steps.push({ title: shortTitle(numbered[1]), body: numbered[1] });
      else if (steps.length) steps[steps.length - 1].body += " " + line;
      else body.push(line);
    }
    const title = first.replace(firstLine, "").trim() || "Untitled guide";
    const summary = meta.summary || body.join(" ") || steps[0]?.body || title;
    const products = terms(meta.model || meta.product || "")
      .map((v) => v.toLowerCase().replace(/[^a-z0-9]/g, ""))
      .filter(Boolean);
    const codes = terms(meta.code || "");
    const mode =
      meta.mode === "guided"
        ? "guided"
        : meta.mode === "answer" || !steps.length
          ? "answer"
          : "steps";
    return {
      id: crypto.randomUUID(),
      version: 1,
      title: title.slice(0, 180),
      products,
      summary: summary.slice(0, 6000),
      keywords: terms(meta.keyword || "").slice(0, 100),
      codes,
      steps,
      mode,
      warning: meta.warning,
      updatedAt: new Date().toISOString(),
      source,
      sourceName,
      section: meta.section || first.match(/^\d+\.\d+/)?.[0] || String(index + 1),
      visibility: "internal",
      status: "draft",
    };
  });
}

export async function parseFile(file: File): Promise<Entry[]> {
  if (file.size > 120 * 1024 * 1024) throw Error("Choose a sample file under 120 MB.");
  let text = "";
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";
    const task = pdfjs.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      useSystemFonts: true,
    });
    try {
      const pdf = await task.promise;
      if (pdf.numPages > 300) throw Error("This demo supports up to 300 pages per file.");
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const { items } = await page.getTextContent();
        const content = items
          .map((x) => ("str" in x ? x.str + (x.hasEOL ? "\n" : " ") : ""))
          .join("")
          .trim();
        if (!content)
          throw Error("Page " + i + " has no readable text. Paste the text for scanned documents.");
        text += content + "\n";
        page.cleanup();
      }
    } finally {
      await task.destroy();
    }
  } else if (/\.docx$/i.test(file.name)) {
    if (file.size > 12 * 1024 * 1024) throw Error("Use a sample Word document under 12 MB.");
    const mammoth = await import("mammoth");
    text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  } else if (/\.(md|txt|markdown)$/i.test(file.name)) text = await file.text();
  else throw Error("Choose a PDF, DOCX, Markdown or TXT file.");
  return splitText(text, file.name);
}
