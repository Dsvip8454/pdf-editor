import { t } from '../../services/i18n/core.ts';
import { useI18n } from '../../services/i18n/react';
import React, { useRef, useState } from 'react';
import { ShieldCheck, ShieldAlert, ShieldQuestion, Upload, FileText, RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Button } from '../UI/Primitives';
import { ToolScreen } from '../Tool/ToolScreen';
import { Notice } from '../Tool/parts';
import { verifyPdfSignatures, type PdfVerificationReport } from '../../services/pdfSignatureVerify';

const formatBytes = (n: number) => {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

export const VerifySignaturesPDF: React.FC = () => {
  useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<PdfVerificationReport | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Please select a valid PDF file.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await verifyPdfSignatures(file);
      setReport(res);
    } catch {
      setError('Could not inspect digital signatures in this PDF.');
      setReport(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolScreen
      title={t("view-pdf.verify.pdf.signatures.93bd01")}
      kind="file"
      holdsWork={Boolean(report)}
      body={(
        <div className="mx-auto w-full max-w-3xl px-4 py-6">
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              void handleFile(f);
            }}
          />

          {!report ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleFile(e.dataTransfer.files?.[0]);
              }}
              className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-12 text-center"
            >
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <ShieldCheck size={30} />
              </div>
              <h2 className="text-lg font-semibold text-stone-100">Verify PDF Digital Signatures</h2>
              <p className="mt-1.5 max-w-md text-sm text-stone-400">
                Check signer identity, certificate details, signing date, and document tamper integrity directly on your device. No upload required.
              </p>
              <div className="mt-6">
                <Button
                  tone="primary"
                  busy={busy}
                  icon={<Upload aria-hidden size={18} />}
                  onClick={() => inputRef.current?.click()}
                >
                  Choose PDF
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                    <FileText size={20} />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-stone-100">{report.fileName}</div>
                    <div className="text-xs text-stone-400">
                      {formatBytes(report.fileSize)} · {report.signatureCount} digital {report.signatureCount === 1 ? 'signature' : 'signatures'} found
                    </div>
                  </div>
                </div>
                <Button
                  tone="secondary"
                  icon={<RefreshCw aria-hidden size={16} />}
                  onClick={() => inputRef.current?.click()}
                >
                  Check another PDF
                </Button>
              </div>

              {report.signatureCount === 0 ? (
                <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-5 text-sm text-amber-200">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertTriangle size={18} />
                    No digital signatures found
                  </div>
                  <p className="mt-1 text-xs text-amber-200/80">
                    This PDF does not contain an embedded cryptographic digital signature (/ByteRange &amp; PKCS#7). Handwritten or image stamps are not cryptographic signatures.
                  </p>
                </div>
              ) : (
                report.signatures.map((sig) => {
                  const isVerified = sig.integrityStatus === 'verified';
                  const isTampered = sig.integrityStatus === 'tampered';
                  return (
                    <div
                      key={sig.index}
                      className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3.5">
                        <div className="flex items-center gap-2.5">
                          {isVerified ? (
                            <CheckCircle2 className="shrink-0 text-emerald-400" size={22} />
                          ) : isTampered ? (
                            <ShieldAlert className="shrink-0 text-red-400" size={22} />
                          ) : (
                            <ShieldQuestion className="shrink-0 text-amber-400" size={22} />
                          )}
                          <div>
                            <div className="text-sm font-semibold text-stone-100">
                              Signature #{sig.index}: {sig.signerName}
                            </div>
                            <div className="text-xs text-stone-400">{sig.integrityNote}</div>
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            isVerified
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : isTampered
                                ? 'bg-red-500/15 text-red-300'
                                : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {isVerified ? 'Integrity Verified' : isTampered ? 'Modified / Tampered' : 'Signature Detected'}
                        </span>
                      </div>

                      <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                        <div>
                          <dt className="text-stone-400">Signer</dt>
                          <dd className="mt-0.5 font-medium text-stone-100">
                            {sig.signerName}{sig.organization ? ` (${sig.organization})` : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-stone-400">Issuer</dt>
                          <dd className="mt-0.5 font-medium text-stone-100">
                            {sig.issuerName || '—'}{sig.issuerOrg ? ` (${sig.issuerOrg})` : ''}
                          </dd>
                        </div>
                        {sig.signingTime && (
                          <div>
                            <dt className="text-stone-400">Signing Time</dt>
                            <dd className="mt-0.5 font-medium text-stone-100">{sig.signingTime}</dd>
                          </div>
                        )}
                        {(sig.validFrom || sig.validTo) && (
                          <div>
                            <dt className="text-stone-400">Certificate Validity</dt>
                            <dd className="mt-0.5 font-medium text-stone-100">
                              {sig.validFrom || '—'} → {sig.validTo || '—'}
                              {sig.certExpired && <span className="ml-1.5 text-amber-400">(Expired)</span>}
                            </dd>
                          </div>
                        )}
                        {sig.reason && (
                          <div>
                            <dt className="text-stone-400">Reason</dt>
                            <dd className="mt-0.5 font-medium text-stone-100">{sig.reason}</dd>
                          </div>
                        )}
                        {sig.location && (
                          <div>
                            <dt className="text-stone-400">Location</dt>
                            <dd className="mt-0.5 font-medium text-stone-100">{sig.location}</dd>
                          </div>
                        )}
                        <div>
                          <dt className="text-stone-400">Format &amp; Hash</dt>
                          <dd className="mt-0.5 font-medium text-stone-100">
                            {[sig.subFilter, sig.digestAlgorithm].filter(Boolean).join(' · ') || 'PDF Digital Signature'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-stone-400">Document Coverage</dt>
                          <dd className="mt-0.5 font-medium text-stone-100">
                            {sig.coversWholeDocument ? 'Covers entire document (100%)' : 'Partial revision (updates added after signing)'}
                          </dd>
                        </div>
                        {sig.serialNumber && (
                          <div className="sm:col-span-2">
                            <dt className="text-stone-400">Certificate Serial</dt>
                            <dd className="mt-0.5 break-all font-mono text-[11px] text-stone-300">{sig.serialNumber}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  );
                })
              )}

              <p className="text-[11px] text-stone-500">
                Note: Verification runs 100% locally in your browser (ByteRange &amp; cryptographic digest check). Online CA revocation (OCSP/CRL) is not queried.
              </p>
            </div>
          )}

          {error && (
            <div className="mt-4">
              <Notice tone="error" role="alert">{error}</Notice>
            </div>
          )}
        </div>
      )}
    />
  );
};
