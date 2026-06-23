export function stripMarkdownInline(text) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/[*_~]/g, "")
    .replace(/<([^ >]+@[^ >]+)>/g, "$1")
    .replace(/<([^>]+)>/g, "$1")
    .trim();
}

export function slugifyGitHubHeading(headingText, existing) {
  const slugBase = stripMarkdownInline(headingText)
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s+/g, "-");

  const slug = slugBase;
  if (!existing) return slug;

  const count = existing.get(slug) ?? 0;
  existing.set(slug, count + 1);
  return count === 0 ? slug : `${slug}-${count}`;
}

function isBlankLine(line) {
  return /^[ \t]*$/.test(line);
}

function startsParagraphBlock(line) {
  return !isBlankLine(line) &&
    !/^( {0,3})(#{1,6})[ \t]+/.test(line) &&
    !/^( {0,3})(-{3,}|_{3,}|\*{3,})[ \t]*$/.test(line) &&
    !/^( {0,3})(>|[-+*][ \t]+|\d+[.)][ \t]+)/.test(line) &&
    !/^( {0,3})(`{3,}|~{3,})/.test(line);
}

function stripBlockQuoteMarkers(line) {
  let rest = line;
  while (true) {
    const match = /^( {0,3})>[ \t]?/.exec(rest);
    if (!match) return rest;
    rest = rest.slice(match[0].length);
  }
}

function codeBlockRanges(markdown) {
  const ranges = [];
  const source = markdown.replace(/\r\n/g, "\n");
  const lines = source.matchAll(/.*(?:\n|$)/g);
  let inFence = null;
  let inParagraph = false;

  for (const match of lines) {
    const rawLine = match[0];
    if (rawLine === "") continue;
    const line = rawLine.replace(/\n$/, "");
    const contentLine = stripBlockQuoteMarkers(line);
    const start = match.index;
    const end = start + rawLine.length;
    const fenceMatch = /^( {0,3})(`{3,}|~{3,})/.exec(contentLine);

    if (inFence) {
      ranges.push([start, end]);
      if (fenceMatch && fenceMatch[2][0] === inFence.char && fenceMatch[2].length >= inFence.length && /^[ \t]*$/.test(contentLine.slice(fenceMatch[0].length))) {
        inFence = null;
      }
      continue;
    }

    if (isBlankLine(contentLine)) {
      inParagraph = false;
      continue;
    }

    if (fenceMatch) {
      inFence = { char: fenceMatch[2][0], length: fenceMatch[2].length };
      ranges.push([start, end]);
      inParagraph = false;
      continue;
    }

    if (/^( {4,}|\t)/.test(contentLine) && !inParagraph) {
      ranges.push([start, end]);
      continue;
    }

    inParagraph = startsParagraphBlock(contentLine) || inParagraph;
  }

  return ranges;
}

function isInRanges(offset, ranges) {
  return ranges.some(([start, end]) => offset >= start && offset < end);
}

export function extractHeadings(markdown) {
  const existing = new Map();
  const anchors = new Set();
  const source = markdown.replace(/\r\n/g, "\n");
  const ranges = codeBlockRanges(source);
  const lines = source.matchAll(/.*(?:\n|$)/g);

  for (const item of lines) {
    const line = item[0].replace(/\n$/, "");
    if (line === "" || isInRanges(item.index, ranges)) continue;
    const match = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line);
    if (!match) continue;
    anchors.add(slugifyGitHubHeading(match[2], existing));
  }

  return anchors;
}

function readDestination(source, openParen) {
  let i = openParen + 1;
  while (source[i] === " " || source[i] === "\t" || source[i] === "\n") i += 1;
  if (source[i] === "<") {
    const start = i + 1;
    const end = source.indexOf(">", start);
    if (end === -1) return { target: source.slice(start), offset: start, malformed: true };
    const close = source.indexOf(")", end + 1);
    if (close === -1) return null;
    return { target: source.slice(start, end), offset: start, malformed: false };
  }

  const start = i;
  let depth = 0;
  for (; i < source.length; i += 1) {
    const char = source[i];
    if (char === "\\") {
      i += 1;
      continue;
    }
    if ((char === " " || char === "\t" || char === "\n") && depth === 0) {
      const tail = readOptionalTitleTail(source, i);
      if (tail) return { target: source.slice(start, i), offset: start, malformed: false };
      if (char !== " ") return { target: source.slice(start, i + 1), offset: start, malformed: true };
    }
    if (/[\x00-\x1F\x7F]/.test(char)) return { target: source.slice(start, i + 1), offset: start, malformed: true };
    if (char === "(") depth += 1;
    if (char === ")") {
      if (depth === 0) return { target: source.slice(start, i).trim(), offset: start, malformed: false };
      depth -= 1;
    }
  }
  return null;
}

function readOptionalTitleTail(source, offset) {
  let i = offset;
  while (source[i] === " " || source[i] === "\t" || source[i] === "\n") i += 1;
  if (source[i] === ")") return true;

  const delimiter = source[i];
  if (delimiter === "\"" || delimiter === "'") {
    i += 1;
    for (; i < source.length; i += 1) {
      if (source[i] === "\\") {
        i += 1;
        continue;
      }
      if (source[i] === delimiter) {
        i += 1;
        while (source[i] === " " || source[i] === "\t" || source[i] === "\n") i += 1;
        return source[i] === ")";
      }
    }
    return false;
  }

  if (delimiter !== "(") return false;
  let depth = 1;
  for (i += 1; i < source.length; i += 1) {
    if (source[i] === "\\") {
      i += 1;
      continue;
    }
    if (source[i] === "(") depth += 1;
    if (source[i] === ")") {
      depth -= 1;
      if (depth === 0) {
        i += 1;
        while (source[i] === " " || source[i] === "\t" || source[i] === "\n") i += 1;
        return source[i] === ")";
      }
    }
  }
  return false;
}

function lineColumnAt(text, offset) {
  let line = 1;
  let column = 1;
  for (let i = 0; i < offset; i += 1) {
    if (text[i] === "\n") {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
  }
  return { line, column };
}

export function extractMarkdownLinks(markdown) {
  const links = [];
  const definitions = new Map();
  const source = markdown.replace(/\r\n/g, "\n");
  const ranges = codeBlockRanges(source);
  const definitionLineRe = /^[ \t]{0,3}\[([^\]]+)]:[ \t]*(.*)$/gm;

  for (const match of source.matchAll(definitionLineRe)) {
    if (isInRanges(match.index, ranges)) continue;
    const label = match[1].trim().toLowerCase();
    const lineStart = match.index + match[0].indexOf(match[2]);
    let target = "";
    let columnOffset = lineStart;
    let malformed = false;
    const rest = match[2];
    const restOffset = lineStart;
    if (rest.startsWith("<")) {
      const end = rest.indexOf(">");
      if (end === -1) {
        target = rest.slice(1);
        columnOffset = restOffset + 1;
        malformed = true;
      } else {
        target = rest.slice(1, end);
        columnOffset = restOffset + 1;
      }
    } else {
      const dest = /^(\S*)/.exec(rest)?.[1] ?? "";
      target = dest;
      columnOffset = restOffset;
    }
    const pos = lineColumnAt(source, columnOffset);
    definitions.set(label, { target, line: pos.line, column: pos.column, image: false, malformed });
  }
  links.push(...definitions.values());

  const inlineRe = /!?\[[^\]\n]*\]\(/g;
  for (const match of source.matchAll(inlineRe)) {
    if (isInRanges(match.index, ranges)) continue;
    const destination = readDestination(source, match.index + match[0].length - 1);
    if (!destination || isInRanges(destination.offset, ranges)) continue;
    const pos = lineColumnAt(source, destination.offset);
    links.push({
      target: destination.target,
      line: pos.line,
      column: pos.column,
      image: match[0].startsWith("!"),
      malformed: destination.malformed
    });
  }

  return links;
}
