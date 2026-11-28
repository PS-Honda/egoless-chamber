# Mermaid to offline SVG

A `svg` figure takes an SVG string. Render the diagram first and paste the result into the pack. The form sanitizes it and renders it as an image contained in the page.

## Render

```bash
export PUPPETEER_EXECUTABLE_PATH=/path/to/chrome-or-chromium
bunx -y @mermaid-js/mermaid-cli@11 -i diagram.mmd -o diagram.svg -c mermaid.json -p puppeteer.json -b transparent
# npx -y @mermaid-js/mermaid-cli@11 ... works the same
```

`puppeteer.json` (needed in containers and as root):

```json
{ "args": ["--no-sandbox", "--disable-dev-shm-usage"] }
```

`mermaid.json`:

```json
{
  "fontFamily": "Noto Sans Thai, Sarabun, sans-serif",
  "htmlLabels": false,
  "flowchart": { "htmlLabels": false },
  "sequence": { "width": 200, "messageMargin": 42, "useMaxWidth": true },
  "theme": "neutral"
}
```

- The first run needs the network to fetch the CLI; later runs use the cache.
- `htmlLabels: false` keeps labels as plain SVG `<text>` instead of `<foreignObject>`, which the page's sanitizer handles best.
- Fonts: the SVG stores text, not outlines, and the browser that renders the page picks the font. The render machine still needs a font with the glyphs you use, or the CLI measures boxes wrongly. For Thai install Noto Sans Thai or Sarabun first (`fc-cache -f` on Linux).
- Export a PNG with `-o diagram.png -w 1600` and open it to check the picture by eye before embedding.

## Embed

Minify whitespace between tags, then put the string in the pack. Generate the page with a script so JSON escaping is not done by hand:

```python
import json, re
svg = re.sub(r">\s+<", "><", open("diagram.svg").read().strip())
item["figure"] = {"type": "svg", "svg": svg, "caption": "…"}
text = json.dumps(pack, ensure_ascii=False, indent=1).replace("</", "<\\/")  # safe inside <script>
```

## Mermaid pitfalls

- Thai has no spaces between words, so lines break mid-word. Put a space in the label where a break is acceptable.
- In `sequenceDiagram` a colon in message text is read as the separator; avoid colons, backticks and parentheses, and spell `>` as a word.
- A `Note` placed right after the participant declarations can overlap the actor label; move it after the first message.
- The page draws the SVG on a paper-colored light panel (`color-scheme: light`), so the diagram matches the light paper theme.
- Use a flow or compare figure when the picture is a simple chain; keep mermaid for sequence, ER and state diagrams.
