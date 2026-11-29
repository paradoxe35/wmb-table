"""Visual lines of a PDF page (text, position, size, styled spans), with the glyph fixes the editions need."""
import re
from collections import Counter

import pymupdf

BOLD, ITALIC = 16, 2
SUPERSCRIPT = 1

CP437_TELLS = set('ΘαÆ╜╔≈ΦΩΓ⌠∙ετ∩√δ└┬╚╫╩╟ⁿ')


def fix_shifted(text):
    """VGR front-matter fonts come out 32 code points low ('4HOUGH' = 'Though')."""
    out = []
    for char in text:
        code = ord(char)
        if char == ' ':
            out.append(char)
        elif char == 'ë':
            out.append('fi')
        elif char == 'ì':
            out.append('fl')
        elif code < 0x60:
            out.append(chr(code + 32))
        else:
            out.append(char)
    return ''.join(out)


def fix_mojibake(text):
    """VGR French fonts: cp1252 bytes read through a cp437 table ('╔cris α lÆange' = 'Écris à l’ange')."""
    if any(c in CP437_TELLS for c in text):
        try:
            text = text.encode('cp437').decode('cp1252')
        except (UnicodeEncodeError, UnicodeDecodeError):
            pass
    return text.replace('½', ' ').replace('÷', 'œ')


def span_style(span):
    flags = span['flags']
    name = span['font'].lower()
    bold = bool(flags & BOLD) or 'bold' in name or 'black' in name
    italic = bool(flags & ITALIC) or 'italic' in name or 'oblique' in name
    return bold, italic


def _main_direction(blocks):
    dirs = Counter()
    for block in blocks:
        for line in block.get('lines', []):
            dirs[(round(line['dir'][0]), round(line['dir'][1]))] += 1
    return dirs.most_common(1)[0][0] if dirs else (1, 0)


def _page_spans(page):
    raw = page.get_text('rawdict', flags=pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_IMAGES)
    direction = _main_direction(raw['blocks'])
    height = page.rect.height
    rotated = direction == (0, -1)

    def point(p):
        return (height - p[1], p[0]) if rotated else p

    def box(b):
        return (height - b[3], b[0], height - b[1], b[2]) if rotated else b

    spans = []
    seen = {}
    for block in raw['blocks']:
        for line in block.get('lines', []):
            # Text in another direction is a watermark or a margin note.
            if (round(line['dir'][0]), round(line['dir'][1])) != direction:
                continue
            for span in line['spans']:
                chars = []
                for char in span['chars']:
                    origin = point(char['origin'])
                    # Overprinted copies (fake bold, shadow titles) repeat a glyph at the same spot.
                    copies = seen.setdefault(char['c'], [])
                    if any(abs(x - origin[0]) < 2.2 and abs(y - origin[1]) < 2.2 for x, y in copies):
                        continue
                    copies.append(origin)
                    chars.append(dict(c=char['c'], bbox=box(char['bbox']), origin=origin))
                if not chars:
                    continue
                parts = []
                prev = None
                for char in chars:
                    if prev is not None and char['c'] != ' ' and prev['c'] != ' ' and char['bbox'][0] - prev['bbox'][2] > 0.22 * span['size']:
                        parts.append(' ')
                    parts.append(char['c'])
                    prev = char
                text = ''.join(parts)
                if not text.strip():
                    continue
                span_box = box(span['bbox'])
                spans.append(dict(text=text, bbox=(min(c['bbox'][0] for c in chars), span_box[1], max(c['bbox'][2] for c in chars), span_box[3]),
                                  size=span['size'], font=span['font'], flags=span['flags'], origin=chars[0]['origin']))
    return spans


def _group_by_baseline(spans):
    spans.sort(key=lambda s: (round(s['origin'][1]), s['bbox'][0]))
    lines = []
    for span in spans:
        y = span['origin'][1]
        target = None
        for line in lines[-3:]:
            same_baseline = abs(line['y'] - y) < max(2.5, 0.35 * span['size'])
            raised_small = span['size'] < 0.8 * line['size'] and line['y0'] - 1 <= span['bbox'][1] <= line['y']
            if same_baseline or raised_small:
                target = line
                break
        if target is None:
            target = dict(y=y, y0=span['bbox'][1], size=span['size'], spans=[])
            lines.append(target)
        target['spans'].append(span)
        if span['size'] > target['size']:
            target['size'] = span['size']
    return lines


def page_lines(page):
    spans = _page_spans(page)
    shifted_fonts = {s['font'] for s in spans if '\x00' in s['text']}
    out = []
    for line in _group_by_baseline(spans):
        ordered = sorted(line['spans'], key=lambda s: s['bbox'][0])
        parts = []
        for k, span in enumerate(ordered):
            text = span['text'].replace('­', '')
            if span['font'] in shifted_fonts:
                text = fix_shifted(text)
            text = fix_mojibake(text)
            span['text'] = text
            if k > 0 and span['bbox'][0] - ordered[k - 1]['bbox'][2] > 0.22 * span['size'] and not parts[-1].endswith(' ') and not text.startswith(' '):
                parts.append(' ')
            parts.append(text)
        text = re.sub(r'\s+', ' ', ''.join(parts))
        visible = [s for s in ordered if s['text'].strip()]
        if not text.strip() or not visible:
            continue
        sizes = Counter()
        for span in ordered:
            sizes[round(span['size'], 1)] += len(span['text'].strip())
        out.append(dict(text=text, x0=min(s['bbox'][0] for s in visible), x1=max(s['bbox'][2] for s in visible), y=line['y'], y0=line['y0'],
                        size=sizes.most_common(1)[0][0], spans=ordered))
    out.sort(key=lambda ln: (round(ln['y']), ln['x0']))
    return out
