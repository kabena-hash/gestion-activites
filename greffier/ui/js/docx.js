// Export Word (.docx) écrit à la main : document, styles, numérotation, pied de page, logo.

const enc = new TextEncoder();

// ---------- ZIP (stockage simple) ----------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, data0] of files) {
    const data = typeof data0 === 'string' ? enc.encode(data0) : data0;
    const nb = enc.encode(name), crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nb.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), nb, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, nb.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nb);
    offset += 30 + nb.length + data.length;
  }
  const csize = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, csize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

// ---------- XML ----------
const x = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u200b-\u200d\ufeff]/g, '').replace(/\u00a0/g, ' ');
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

function run(text, f) {
  let rpr = '';
  if (f.b) rpr += '<w:b/>';
  if (f.i) rpr += '<w:i/>';
  if (f.u) rpr += '<w:u w:val="single"/>';
  if (f.hl) rpr += '<w:highlight w:val="yellow"/>';
  if (f.caps) rpr += '<w:caps/>';
  const parts = String(text).split('\n');
  return parts.map((t, k) => `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}${k ? '<w:br/>' : ''}<w:t xml:space="preserve">${x(t)}</w:t></w:r>`).join('');
}

function runs(node, f = {}) {
  let out = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) {
      const t = n.nodeValue.replace(/\s+/g, ' ');
      if (t) out += run(t, f);
    } else if (n.nodeType === 1) {
      const tag = n.tagName;
      if (tag === 'BR') { out += '<w:r><w:br/></w:r>'; continue; }
      if (/^(UL|OL|TABLE)$/.test(tag)) continue;
      const g = { ...f };
      if (tag === 'STRONG' || tag === 'B') g.b = true;
      if (tag === 'EM' || tag === 'I') g.i = true;
      if (tag === 'U') g.u = true;
      if (n.classList && n.classList.contains('a-completer')) g.hl = true;
      const st = n.getAttribute && n.getAttribute('style') || '';
      if (/font-weight:\s*(bold|[6-9]00)/.test(st)) g.b = true;
      if (/font-style:\s*italic/.test(st)) g.i = true;
      if (/text-decoration[^;]*underline/.test(st)) g.u = true;
      out += runs(n, g);
    }
  }
  return out;
}

function align(el) {
  const st = (el.getAttribute('style') || '') + ' ' + (el.getAttribute('align') || '');
  if (/center/.test(st)) return 'center';
  if (/right/.test(st)) return 'right';
  if (/justify/.test(st)) return 'both';
  return null;
}

function para(inner, { style, jc, keepNext, spacingAfter, indent } = {}) {
  let ppr = '';
  if (style) ppr += `<w:pStyle w:val="${style}"/>`;
  if (keepNext) ppr += '<w:keepNext/>';
  if (spacingAfter != null) ppr += `<w:spacing w:after="${spacingAfter}"/>`;
  if (indent) ppr += `<w:ind w:left="${indent}"/>`;
  if (jc) ppr += `<w:jc w:val="${jc}"/>`;
  return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${inner}</w:p>`;
}

// ---------- Conversion ----------
export function htmlVersDocx(html, { police = 'Cambria', titre = 'Document', organisation = '' } = {}) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const media = [];
  const nums = []; // { abs: 0|1 }
  let imgId = 0;

  const imageXml = (img, maxH = 720000) => {
    const src = img.getAttribute('src') || '';
    const m = src.match(/^data:image\/(png|jpe?g);base64,(.+)$/);
    if (!m) return '';
    const ext = m[1].startsWith('jp') ? 'jpeg' : 'png';
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const id = ++imgId;
    media.push({ name: `media/image${id}.${ext}`, bytes, rid: `rIdImg${id}` });
    const w0 = Number(img.dataset.w) || 1, h0 = Number(img.dataset.h) || 1;
    const cy = maxH, cx = Math.round(maxH * (w0 / h0));
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Logo ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="logo.${ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };

  const list = (el, lvl = 0, numId = null) => {
    if (numId == null) { nums.push({ abs: el.tagName === 'OL' ? 1 : 0 }); numId = nums.length; }
    let out = '';
    for (const li of el.children) {
      if (li.tagName !== 'LI') continue;
      const inner = runs(li);
      out += `<w:p><w:pPr><w:pStyle w:val="Liste"/><w:numPr><w:ilvl w:val="${Math.min(lvl, 2)}"/><w:numId w:val="${numId}"/></w:numPr></w:pPr>${inner}</w:p>`;
      for (const sub of li.children) if (sub.tagName === 'UL' || sub.tagName === 'OL') out += list(sub, lvl + 1, null);
    }
    return out;
  };

  const cellXml = (td, { borders = true, w = null, head = false, shade = false } = {}) => {
    let inner = blocks(td, { inCell: true, head });
    if (!/<w:p[ >]/.test(inner)) inner = '<w:p/>';
    const tcpr = `${w ? `<w:tcW w:w="${w}" w:type="pct"/>` : ''}${shade ? '<w:shd w:val="clear" w:color="auto" w:fill="EFE8DA"/>' : ''}${borders ? '' : '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>'}<w:vAlign w:val="${borders ? 'top' : 'center'}"/>`;
    return `<w:tc><w:tcPr>${tcpr}</w:tcPr>${inner}</w:tc>`;
  };

  const table = (el) => {
    const cls = el.classList;
    const rows = [...el.querySelectorAll(':scope > thead > tr, :scope > tbody > tr, :scope > tr')];
    if (!rows.length) return '';
    const cols = Math.max(...rows.map((r) => r.children.length));
    if (cls.contains('entete')) {
      const tds = [...rows[0].children];
      const cells = tds.map((td) => {
        if (td.classList.contains('entete-logo')) {
          const img = td.querySelector('img');
          return `<w:tc><w:tcPr><w:tcW w:w="900" w:type="pct"/><w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:right w:val="nil"/></w:tcBorders><w:vAlign w:val="center"/></w:tcPr><w:p>${img ? imageXml(img) : ''}</w:p></w:tc>`;
        }
        return cellXml(td, { borders: false, w: tds.length > 1 ? 4100 : 5000 }).replace('<w:bottom w:val="nil"/>', '');
      }).join('');
      return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="single" w:sz="8" w:space="0" w:color="8E3519"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders><w:tblCellMar><w:bottom w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${tds.map(() => '<w:gridCol/>').join('')}</w:tblGrid><w:tr>${cells}</w:tr></w:tbl>${para('', { spacingAfter: 120 })}`;
    }
    const sig = cls.contains('signatures');
    const pct = Math.floor(5000 / cols);
    const body = rows.map((tr, ri) => {
      const isHead = tr.parentElement.tagName === 'THEAD' || [...tr.children].every((c) => c.tagName === 'TH');
      const cells = [...tr.children].map((td) => cellXml(td, { borders: !sig, w: pct, head: isHead || td.tagName === 'TH', shade: !sig && (isHead || td.tagName === 'TH') }));
      while (cells.length < cols) cells.push(cellXml(doc.createElement('td'), { borders: !sig, w: pct }));
      return `<w:tr>${isHead && ri === 0 ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${cells.join('')}</w:tr>`;
    }).join('');
    const borders = sig
      ? '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>'
      : '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="9C9384"/><w:left w:val="single" w:sz="4" w:color="9C9384"/><w:bottom w:val="single" w:sz="4" w:color="9C9384"/><w:right w:val="single" w:sz="4" w:color="9C9384"/><w:insideH w:val="single" w:sz="4" w:color="9C9384"/><w:insideV w:val="single" w:sz="4" w:color="9C9384"/></w:tblBorders>';
    return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>${borders}<w:tblLayout w:type="autofit"/><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${Array.from({ length: cols }, () => '<w:gridCol/>').join('')}</w:tblGrid>${body}</w:tbl>${para('', { spacingAfter: 60 })}`;
  };

  function blocks(root, ctx = {}) {
    let out = '';
    let loose = '';
    const flush = () => { if (loose.trim()) out += para(loose, ctx.inCell ? { style: ctx.head ? 'CelluleTete' : 'Cellule' } : {}); loose = ''; };
    for (const n of root.childNodes) {
      if (n.nodeType === 3) { if (n.nodeValue.trim()) loose += run(n.nodeValue.replace(/\s+/g, ' '), {}); continue; }
      if (n.nodeType !== 1) continue;
      const t = n.tagName, cls = n.classList;
      if (/^(STRONG|B|EM|I|U|SPAN|BR|A)$/.test(t)) { const wrap = doc.createElement('span'); wrap.append(n.cloneNode(true)); loose += runs(wrap); continue; }
      flush();
      if (t === 'H1') out += para(runs(n), { style: cls.contains('doc-titre') ? 'TitreDoc' : 'Titre1', keepNext: true });
      else if (t === 'H2') out += para(runs(n), { style: 'Titre1', keepNext: true });
      else if (t === 'H3') out += para(runs(n), { style: 'Titre2', keepNext: true });
      else if (t === 'H4') out += para(runs(n), { style: 'Titre3', keepNext: true });
      else if (t === 'P') {
        let style = ctx.inCell ? (ctx.head ? 'CelluleTete' : 'Cellule') : null;
        if (cls.contains('doc-sous-titre')) style = 'SousTitreDoc';
        else if (cls.contains('doc-objet')) style = 'ObjetDoc';
        else if (cls.contains('entete-org')) style = 'EnteteOrg';
        else if (cls.contains('entete-sous')) style = 'EnteteSous';
        else if (cls.contains('entete-adr')) style = 'EnteteAdr';
        else if (cls.contains('fait-a')) style = 'FaitA';
        else if (cls.contains('sig-qualite')) style = 'SigQualite';
        else if (cls.contains('sig-nom')) style = 'SigNom';
        else if (cls.contains('sig-espace')) style = 'SigEspace';
        else if (cls.contains('decision') || cls.contains('vote') || cls.contains('action')) style = 'Decision';
        out += para(runs(n), { style, jc: align(n) });
      } else if (t === 'UL' || t === 'OL') out += list(n);
      else if (t === 'TABLE') out += table(n);
      else if (t === 'BLOCKQUOTE') out += blocks(n, ctx).replace(/<w:pPr>/g, '<w:pPr><w:ind w:left="567"/>');
      else if (t === 'HR') out += para('', { style: 'Filet' });
      else if (t === 'IMG') out += para(imageXml(n, 900000), { jc: 'center' });
      else out += blocks(n, ctx);
    }
    flush();
    return out;
  }

  const body = blocks(doc.body);
  const sect = `<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1304" w:right="1304" w:bottom="1304" w:left="1418" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}${sect}</w:body></w:document>`;

  const F = x(police);
  const st = (id, name, ppr, rpr, extra = '') => `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${extra}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${F}" w:hAnsi="${F}" w:cs="${F}" w:eastAsia="${F}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="288" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Titre1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="B4492A"/></w:pBdr><w:spacing w:before="320" w:after="140"/><w:jc w:val="left"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:caps/><w:color w:val="1E2421"/><w:spacing w:val="10"/><w:sz w:val="24"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titre2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="100"/><w:jc w:val="left"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="8E3519"/><w:sz w:val="23"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titre3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/><w:jc w:val="left"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:i/><w:sz w:val="22"/></w:rPr></w:style>
${st('TitreDoc', 'Titre du document', '<w:spacing w:before="240" w:after="60"/><w:jc w:val="center"/>', '<w:b/><w:spacing w:val="40"/><w:sz w:val="34"/><w:color w:val="1E2421"/>')}
${st('SousTitreDoc', 'Sous-titre du document', '<w:spacing w:after="60"/><w:jc w:val="center"/>', '<w:i/><w:sz w:val="24"/>')}
${st('ObjetDoc', 'Objet du document', '<w:spacing w:after="300"/><w:jc w:val="center"/>', '<w:sz w:val="22"/><w:color w:val="4A524D"/>')}
${st('EnteteOrg', 'En-tête organisation', '<w:spacing w:after="20"/><w:jc w:val="left"/>', '<w:b/><w:caps/><w:spacing w:val="20"/><w:sz w:val="24"/>')}
${st('EnteteSous', 'En-tête sous-titre', '<w:spacing w:after="20"/><w:jc w:val="left"/>', '<w:i/><w:sz w:val="20"/>')}
${st('EnteteAdr', 'En-tête adresse', '<w:spacing w:after="0"/><w:jc w:val="left"/>', '<w:sz w:val="17"/><w:color w:val="4A524D"/>')}
${st('FaitA', 'Fait à', '<w:spacing w:before="360" w:after="240"/><w:jc w:val="right"/>', '<w:i/>')}
${st('SigQualite', 'Signature qualité', '<w:spacing w:after="0"/><w:jc w:val="center"/>', '<w:b/>')}
${st('SigEspace', 'Signature espace', '<w:spacing w:before="0" w:after="900"/><w:jc w:val="center"/>', '')}
${st('SigNom', 'Signature nom', '<w:spacing w:after="0"/><w:jc w:val="center"/>', '')}
${st('Decision', 'Décision', '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="2E5546"/></w:pBdr><w:ind w:left="227"/><w:spacing w:before="80" w:after="140"/>', '')}
${st('Cellule', 'Cellule', '<w:spacing w:after="0" w:line="252" w:lineRule="auto"/><w:jc w:val="left"/>', '<w:sz w:val="20"/>')}
${st('CelluleTete', 'Cellule en-tête', '<w:spacing w:after="0"/><w:jc w:val="left"/>', '<w:b/><w:sz w:val="20"/>')}
${st('Liste', 'Liste', '<w:spacing w:after="60"/>', '')}
${st('Filet', 'Filet', '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="9C9384"/></w:pBdr>', '')}
${st('PiedPage', 'Pied de page', '<w:spacing w:after="0"/><w:jc w:val="center"/>', '<w:sz w:val="16"/><w:color w:val="6B6F66"/>')}
</w:styles>`;

  const lvl = (abs, i) => abs
    ? `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${['decimal', 'lowerLetter', 'lowerRoman'][i]}"/><w:lvlText w:val="%${i + 1}${i ? ')' : '.'}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${425 + i * 425}" w:hanging="340"/></w:pPr></w:lvl>`
    : `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${['•', '◦', '▪'][i]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${425 + i * 425}" w:hanging="284"/></w:pPr><w:rPr><w:color w:val="8E3519"/></w:rPr></w:lvl>`;
  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${W}>
<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${[0, 1, 2].map((i) => lvl(0, i)).join('')}</w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${[0, 1, 2].map((i) => lvl(1, i)).join('')}</w:abstractNum>
${nums.map((n, k) => `<w:num w:numId="${k + 1}"><w:abstractNumId w:val="${n.abs}"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}
</w:numbering>`;

  const pied = [organisation, titre].filter(Boolean).join('  ·  ');
  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${W}><w:p><w:pPr><w:pStyle w:val="PiedPage"/></w:pPr>${run(pied ? pied + '  ·  Page ' : 'Page ', {})}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>${run(' sur ', {})}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;

  const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings ${W}><w:updateFields w:val="true"/><w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(titre)}</dc:title><dc:creator>Greffier</dc:creator><dc:language>fr-FR</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Greffier</Application></Properties>`;

  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>${media.map((m) => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${m.name}"/>`).join('')}</Relationships>`;

  return zip([
    ['[Content_Types].xml', ct],
    ['_rels/.rels', rels],
    ['docProps/core.xml', coreXml],
    ['docProps/app.xml', appXml],
    ['word/document.xml', documentXml],
    ['word/styles.xml', stylesXml],
    ['word/numbering.xml', numberingXml],
    ['word/settings.xml', settingsXml],
    ['word/footer1.xml', footerXml],
    ['word/_rels/document.xml.rels', docRels],
    ...media.map((m) => ['word/' + m.name, m.bytes]),
  ]);
}
