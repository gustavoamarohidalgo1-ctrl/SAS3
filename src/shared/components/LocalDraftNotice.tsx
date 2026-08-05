export function LocalDraftNotice({ children }: { children: string }) {
  return (
    <div className="import-result warning local-draft-notice" role="note">
      <strong>Borrador local, no autoritativo.</strong> {children}
    </div>
  );
}
