/**
 * A one-page PDF of plain lines in Helvetica, enough for the app's PDF import to extract.
 * Latin-1 covers the accents of French and Spanish; curly quotes and dashes are folded into it.
 */
export function buildSimplePdf(lines: string[]): Buffer {
    const text = lines
        .map((line, index) => {
            const size = index === 0 ? 20 : 12;
            const y = index === 0 ? 780 : 740 - (index - 1) * 22;
            return `BT /F1 ${size} Tf 60 ${y} Td (${escapePdfText(line)}) Tj ET`;
        })
        .join('\n');
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
        `<< /Length ${Buffer.byteLength(text, 'latin1')} >>\nstream\n${text}\nendstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    ];
    let body = '%PDF-1.4\n';
    const offsets: number[] = [];
    objects.forEach((object, index) => {
        offsets.push(Buffer.byteLength(body, 'latin1'));
        body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xref = Buffer.byteLength(body, 'latin1');
    body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    body += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
    body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(body, 'latin1');
}

function escapePdfText(line: string): string {
    return line
        .replace(/[’‘]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/—/g, '-')
        .replace(/[\\()]/g, (char) => `\\${char}`);
}
