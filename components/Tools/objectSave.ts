// ikCurrent returns the same Uint8Array until PDFium edits or undoes the document.
export function deliveredCurrentCopy(
  status: 'preview' | 'delivered',
  generation: number,
  currentGeneration: number,
  sent: Uint8Array | null,
  current: { bytes: Uint8Array | null } | undefined,
) {
  return status === 'delivered' && generation === currentGeneration
    && current !== undefined && current.bytes === sent;
}
