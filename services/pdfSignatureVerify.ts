export interface PdfSignatureInfo {
  index: number;
  fieldName?: string;
  signerName: string;
  organization?: string;
  issuerName?: string;
  issuerOrg?: string;
  signingTime?: string;
  reason?: string;
  location?: string;
  subFilter?: string;
  filter?: string;
  serialNumber?: string;
  validFrom?: string;
  validTo?: string;
  certExpired?: boolean;
  digestAlgorithm?: string;
  coversWholeDocument: boolean;
  integrityStatus: 'verified' | 'tampered' | 'unknown';
  integrityNote: string;
  byteRange: [number, number, number, number];
}

export interface PdfVerificationReport {
  fileName: string;
  fileSize: number;
  signatureCount: number;
  signatures: PdfSignatureInfo[];
}

interface Asn1Node {
  tag: number;
  start: number;
  headerLen: number;
  len: number;
  end: number;
  children?: Asn1Node[];
}

const parseAsn1 = (buf: Uint8Array, offset = 0, limit = buf.length): Asn1Node | null => {
  if (offset >= limit) return null;
  const tag = buf[offset];
  if (offset + 1 >= limit) return null;
  let lenByte = buf[offset + 1];
  let headerLen = 2;
  let len = 0;

  if ((lenByte & 0x80) === 0) {
    len = lenByte;
  } else {
    const numBytes = lenByte & 0x7f;
    if (numBytes === 0 || numBytes > 4 || offset + 2 + numBytes > limit) return null;
    for (let i = 0; i < numBytes; i++) {
      len = (len << 8) | buf[offset + 2 + i];
    }
    headerLen = 2 + numBytes;
  }

  const end = offset + headerLen + len;
  if (end > limit || len < 0) return null;

  const node: Asn1Node = { tag, start: offset, headerLen, len, end };
  const isConstructed = (tag & 0x20) !== 0;
  if (isConstructed) {
    const children: Asn1Node[] = [];
    let pos = offset + headerLen;
    while (pos < end) {
      const child = parseAsn1(buf, pos, end);
      if (!child || child.end <= pos) break;
      children.push(child);
      pos = child.end;
    }
    node.children = children;
  }
  return node;
};

const readOid = (buf: Uint8Array, node: Asn1Node): string => {
  const s = node.start + node.headerLen;
  const e = node.end;
  if (s >= e) return '';
  const parts: number[] = [Math.floor(buf[s] / 40), buf[s] % 40];
  let val = 0;
  for (let i = s + 1; i < e; i++) {
    const b = buf[i];
    val = (val << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) {
      parts.push(val);
      val = 0;
    }
  }
  return parts.join('.');
};

const decodeAsn1String = (buf: Uint8Array, node: Asn1Node): string => {
  const slice = buf.subarray(node.start + node.headerLen, node.end);
  if (node.tag === 0x1e) {
    // BMPString (UTF-16BE)
    let out = '';
    for (let i = 0; i + 1 < slice.length; i += 2) {
      out += String.fromCharCode((slice[i] << 8) | slice[i + 1]);
    }
    return out.trim();
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(slice).trim();
};

const decodeAsn1Time = (buf: Uint8Array, node: Asn1Node): Date | null => {
  const raw = new TextDecoder('ascii').decode(buf.subarray(node.start + node.headerLen, node.end)).trim();
  let m: RegExpMatchArray | null;
  if (node.tag === 0x17) {
    // UTCTime YYMMDDHHMMSSZ
    m = raw.match(/^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z?$/);
    if (!m) return null;
    const yy = parseInt(m[1], 10);
    const year = yy >= 50 ? 1900 + yy : 2000 + yy;
    return new Date(Date.UTC(year, parseInt(m[2], 10) - 1, parseInt(m[3], 10), parseInt(m[4], 10), parseInt(m[5], 10), parseInt(m[6] || '0', 10)));
  }
  if (node.tag === 0x18) {
    // GeneralizedTime YYYYMMDDHHMMSSZ
    m = raw.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z?$/);
    if (!m) return null;
    return new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), parseInt(m[4], 10), parseInt(m[5], 10), parseInt(m[6] || '0', 10)));
  }
  return null;
};

const formatDate = (d: Date | null): string | undefined => {
  if (!d || Number.isNaN(d.getTime())) return undefined;
  return d.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
};

const parsePdfDate = (raw?: string): string | undefined => {
  if (!raw) return undefined;
  const m = raw.match(/D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([+-Z])?(\d{2})?'?(\d{2})?/);
  if (!m) return raw;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2] || '1', 10) - 1;
  const day = parseInt(m[3] || '1', 10);
  const hh = parseInt(m[4] || '0', 10);
  const mm = parseInt(m[5] || '0', 10);
  const ss = parseInt(m[6] || '0', 10);
  let offsetMin = 0;
  if (m[7] === '+' || m[7] === '-') {
    const sign = m[7] === '+' ? 1 : -1;
    offsetMin = sign * (parseInt(m[8] || '0', 10) * 60 + parseInt(m[9] || '0', 10));
  }
  const utcMs = Date.UTC(year, month, day, hh, mm, ss) - offsetMin * 60_000;
  return formatDate(new Date(utcMs));
};

const extractDnFields = (buf: Uint8Array, nameNode: Asn1Node): Record<string, string> => {
  const fields: Record<string, string> = {};
  const oidMap: Record<string, string> = {
    '2.5.4.3': 'CN',
    '2.5.4.10': 'O',
    '2.5.4.11': 'OU',
    '2.5.4.6': 'C',
    '1.2.840.113549.1.9.1': 'EMAIL',
  };
  for (const rdn of nameNode.children ?? []) {
    for (const atv of rdn.children ?? []) {
      const pair = atv.children ?? [];
      if (pair.length >= 2 && pair[0].tag === 0x06) {
        const oid = readOid(buf, pair[0]);
        const key = oidMap[oid];
        if (key && !fields[key]) {
          fields[key] = decodeAsn1String(buf, pair[1]);
        }
      }
    }
  }
  return fields;
};

const DIGEST_OIDS: Record<string, { name: string; webCrypto: string }> = {
  '2.16.840.1.101.3.4.2.1': { name: 'SHA-256', webCrypto: 'SHA-256' },
  '2.16.840.1.101.3.4.2.2': { name: 'SHA-384', webCrypto: 'SHA-384' },
  '2.16.840.1.101.3.4.2.3': { name: 'SHA-512', webCrypto: 'SHA-512' },
  '1.3.14.3.2.26': { name: 'SHA-1', webCrypto: 'SHA-1' },
};

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

const fromHex = (hex: string): Uint8Array => {
  const clean = hex.replace(/\s+/g, '');
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
};

const parseCmsDer = (der: Uint8Array) => {
  const result: {
    subjectCn?: string;
    subjectOrg?: string;
    issuerCn?: string;
    issuerOrg?: string;
    serialNumber?: string;
    validFrom?: Date | null;
    validTo?: Date | null;
    digestAlg?: { name: string; webCrypto: string };
    messageDigestHex?: string;
  } = {};

  const root = parseAsn1(der, 0, der.length);
  if (!root?.children) return result;

  // ContentInfo -> [0] EXPLICIT SignedData -> SEQUENCE
  const contentWrapper = root.children.find(c => c.tag === 0xa0);
  const signedData = contentWrapper?.children?.[0];
  if (!signedData?.children) return result;

  // Find digestAlgorithms SET (tag 0x31)
  for (const child of signedData.children) {
    if (child.tag === 0x31 && !result.digestAlg) {
      const algSeq = child.children?.[0];
      const oidNode = algSeq?.children?.[0];
      if (oidNode?.tag === 0x06) {
        const oid = readOid(der, oidNode);
        if (DIGEST_OIDS[oid]) result.digestAlg = DIGEST_OIDS[oid];
      }
    }
  }

  // Certificates [0] IMPLICIT (tag 0xa0)
  const certsNode = signedData.children.find(c => c.tag === 0xa0);
  const firstCert = certsNode?.children?.[0];
  const tbs = firstCert?.children?.[0];
  if (tbs?.children && tbs.children.length >= 6) {
    let idx = 0;
    if (tbs.children[0].tag === 0xa0) idx = 1; // optional version
    const serialNode = tbs.children[idx];
    if (serialNode?.tag === 0x02) {
      result.serialNumber = toHex(der.subarray(serialNode.start + serialNode.headerLen, serialNode.end)).toUpperCase();
    }
    const issuerNode = tbs.children[idx + 2];
    const validityNode = tbs.children[idx + 3];
    const subjectNode = tbs.children[idx + 4];

    if (issuerNode?.children) {
      const dn = extractDnFields(der, issuerNode);
      result.issuerCn = dn.CN || dn.OU;
      result.issuerOrg = dn.O;
    }
    if (subjectNode?.children) {
      const dn = extractDnFields(der, subjectNode);
      result.subjectCn = dn.CN || dn.OU || dn.EMAIL;
      result.subjectOrg = dn.O;
    }
    if (validityNode?.children && validityNode.children.length >= 2) {
      result.validFrom = decodeAsn1Time(der, validityNode.children[0]);
      result.validTo = decodeAsn1Time(der, validityNode.children[1]);
    }
  }

  // Walk SignerInfos to find messageDigest attribute (OID 1.2.840.113549.1.9.4)
  const findMessageDigest = (node: Asn1Node): string | undefined => {
    if (node.tag === 0x30 && node.children && node.children.length >= 2 && node.children[0].tag === 0x06) {
      const oid = readOid(der, node.children[0]);
      if (oid === '1.2.840.113549.1.9.4') {
        const valSet = node.children[1];
        const oct = valSet.children?.[0];
        if (oct && oct.tag === 0x04) {
          return toHex(der.subarray(oct.start + oct.headerLen, oct.end));
        }
      }
    }
    for (const c of node.children ?? []) {
      const found = findMessageDigest(c);
      if (found) return found;
    }
    return undefined;
  };
  result.messageDigestHex = findMessageDigest(signedData);
  return result;
};

const extractPdfString = (dictText: string, key: string): string | undefined => {
  // Match /Key (text) or /Key <hex>
  const parenRe = new RegExp(`/${key}\\s*\\(((?:\\\\.|[^\\\\)])*)\\)`);
  const pm = dictText.match(parenRe);
  if (pm) {
    return pm[1]
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\([()\\])/g, '$1')
      .trim();
  }
  const hexRe = new RegExp(`/${key}\\s*<([0-9a-fA-F\\s]+)>`);
  const hm = dictText.match(hexRe);
  if (hm) {
    const bytes = fromHex(hm[1]);
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      let out = '';
      for (let i = 2; i + 1 < bytes.length; i += 2) {
        out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      }
      return out.trim();
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes).trim();
  }
  return undefined;
};

const extractPdfName = (dictText: string, key: string): string | undefined => {
  const m = dictText.match(new RegExp(`/${key}\\s*/([^\\s/<>\\[\\]()]+)`));
  return m?.[1];
};

export const verifyPdfSignatures = async (file: File): Promise<PdfVerificationReport> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const raw = new TextDecoder('latin1').decode(bytes);
  const signatures: PdfSignatureInfo[] = [];

  const brRegex = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = brRegex.exec(raw)) !== null) {
    const a = parseInt(match[1], 10);
    const b = parseInt(match[2], 10);
    const c = parseInt(match[3], 10);
    const d = parseInt(match[4], 10);

    if (a < 0 || b < 0 || c < 0 || d < 0 || a + b > bytes.length || c + d > bytes.length || c < a + b) {
      continue;
    }

    idx += 1;
    // Extract surrounding dictionary text (excluding the huge /Contents hex blob)
    const dictStart = Math.max(0, raw.lastIndexOf('<<', match.index));
    const dictEnd = Math.min(raw.length, raw.indexOf('>>', match.index) + 2);
    const dictSlice = dictEnd > dictStart ? raw.slice(dictStart, dictEnd) : raw.slice(Math.max(0, match.index - 400), Math.min(raw.length, match.index + 800));
    const dictMeta = dictSlice.replace(/\/Contents\s*<[0-9a-fA-F\s]+>/, '/Contents <>');

    // /Contents sits between a+b and c
    const between = raw.slice(a + b, c);
    const hexMatch = between.match(/<([0-9a-fA-F\s]+)>/);
    const hexContent = hexMatch ? hexMatch[1].replace(/\s+/g, '') : '';
    const derBytes = hexContent ? fromHex(hexContent) : new Uint8Array(0);
    const cms = derBytes.length > 16 ? parseCmsDer(derBytes) : {};

    const coversWholeDocument = a === 0 && (c + d) === bytes.length;
    let integrityStatus: 'verified' | 'tampered' | 'unknown' = 'unknown';
    let integrityNote = 'Signature found, but cryptographic digest could not be verified in-browser.';

    if (cms.messageDigestHex && cms.digestAlg && typeof crypto !== 'undefined' && crypto.subtle) {
      try {
        const signedBytes = new Uint8Array(b + d);
        signedBytes.set(bytes.subarray(a, a + b), 0);
        signedBytes.set(bytes.subarray(c, c + d), b);
        const computed = new Uint8Array(await crypto.subtle.digest(cms.digestAlg.webCrypto, signedBytes));
        const computedHex = toHex(computed);
        if (computedHex.toLowerCase() === cms.messageDigestHex.toLowerCase()) {
          integrityStatus = 'verified';
          integrityNote = coversWholeDocument
            ? 'Document integrity verified — no bytes modified after signing.'
            : 'Signed revision is intact, but incremental updates were added after this signature.';
        } else {
          integrityStatus = 'tampered';
          integrityNote = 'Hash mismatch — the signed content appears to have been modified.';
        }
      } catch {
        integrityStatus = 'unknown';
      }
    }

    const now = Date.now();
    const certExpired = cms.validTo ? cms.validTo.getTime() < now : undefined;
    const pdfName = extractPdfString(dictMeta, 'Name');
    const signerName = cms.subjectCn || pdfName || 'Unknown Signer';

    signatures.push({
      index: idx,
      signerName,
      organization: cms.subjectOrg,
      issuerName: cms.issuerCn,
      issuerOrg: cms.issuerOrg,
      signingTime: parsePdfDate(extractPdfString(dictMeta, 'M')),
      reason: extractPdfString(dictMeta, 'Reason'),
      location: extractPdfString(dictMeta, 'Location'),
      subFilter: extractPdfName(dictMeta, 'SubFilter'),
      filter: extractPdfName(dictMeta, 'Filter'),
      serialNumber: cms.serialNumber,
      validFrom: formatDate(cms.validFrom ?? null),
      validTo: formatDate(cms.validTo ?? null),
      certExpired,
      digestAlgorithm: cms.digestAlg?.name,
      coversWholeDocument,
      integrityStatus,
      integrityNote,
      byteRange: [a, b, c, d],
    });
  }

  return {
    fileName: file.name,
    fileSize: file.size,
    signatureCount: signatures.length,
    signatures,
  };
};
